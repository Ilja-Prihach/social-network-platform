import { Body, Controller, Header, HttpCode, Inject, Post, Req, Res } from '@nestjs/common';
import type { IncomingHttpHeaders } from 'node:http';
import { PublicHttpError } from '../../shared/public-http-error';
import { PasswordRecoveryService } from './password-recovery.service';
import { RegistrationLimiter } from './registration-limiter';
import { RecoveryCaptcha } from './recovery-captcha';
import {
  assertSessionMutation,
  readSessionSecret,
  SESSION_ORIGIN,
  sessionCookie,
  sessionCookieName,
} from './session-http';
import {
  validateRecoveryCompletion,
  validateRecoveryRequest,
} from './password-recovery.validation';
interface Request {
  headers: IncomingHttpHeaders;
  ip?: string;
  socket: { remoteAddress?: string };
}
@Controller('api/v1/auth')
export class PasswordRecoveryController {
  constructor(
    private readonly recovery: PasswordRecoveryService,
    private readonly limiter: RegistrationLimiter,
    private readonly captcha: RecoveryCaptcha,
    @Inject(SESSION_ORIGIN) private readonly origin: string | null,
  ) {}
  private guard(req: Request, key: string, limit: number): string {
    if (!this.origin)
      throw new PublicHttpError(503, 'RECOVERY_UNAVAILABLE', 'Password recovery is unavailable');
    assertSessionMutation(req.headers, this.origin);
    this.limiter.check(`recovery-${key}:${req.ip ?? req.socket.remoteAddress ?? 'unknown'}`, limit);
    return this.origin;
  }
  @Post('password-recovery')
  @HttpCode(204)
  @Header('Cache-Control', 'no-store')
  async request(@Body() body: unknown, @Req() req: Request): Promise<void> {
    this.guard(req, 'request', 5);
    const input = validateRecoveryRequest(body);
    await this.captcha.verify(input.recaptcha);
    await this.recovery.request(input.email, input.locale);
  }
  @Post('new-password')
  @HttpCode(204)
  @Header('Cache-Control', 'no-store')
  async complete(
    @Body() body: unknown,
    @Req() req: Request,
    @Res({ passthrough: true }) res: { setHeader(name: string, value: string): void },
  ): Promise<void> {
    const origin = this.guard(req, 'complete', 10);
    const input = validateRecoveryCompletion(body);
    const secret = readSessionSecret(req.headers.cookie, sessionCookieName(origin));
    if (await this.recovery.complete(input.recoveryCode, input.newPassword, secret))
      res.setHeader('Set-Cookie', sessionCookie(origin));
  }
}
