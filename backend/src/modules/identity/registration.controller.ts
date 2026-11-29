import { Body, Controller, HttpCode, Post, Req } from '@nestjs/common';
import { RegistrationService } from './registration.service';
import { RegistrationLimiter } from './registration-limiter';
import {
  validateConfirmation,
  validateEmailResend,
  validateRegistration,
} from './registration.validation';

interface RegistrationRequest {
  ip?: string;
  socket: { remoteAddress?: string };
}

function requestKey(request: RegistrationRequest): string {
  // Do not trust arbitrary X-Forwarded-For supplied by the caller.
  return request.ip ?? request.socket.remoteAddress ?? 'unknown';
}

@Controller('api/v1/auth')
export class RegistrationController {
  constructor(
    private readonly registration: RegistrationService,
    private readonly limiter: RegistrationLimiter,
  ) {}

  @Post('registration')
  @HttpCode(202)
  async register(
    @Body() body: unknown,
    @Req() request: RegistrationRequest,
  ): Promise<{ ok: true }> {
    this.limiter.check(`registration:${requestKey(request)}`, 20);
    const input = validateRegistration(body);
    await this.registration.registerPublic(input);
    return { ok: true };
  }

  @Post('registration-confirmation')
  @HttpCode(204)
  async confirm(@Body() body: unknown, @Req() request: RegistrationRequest): Promise<void> {
    this.limiter.check(`confirmation:${requestKey(request)}`, 60);
    const { confirmationCode } = validateConfirmation(body);
    await this.registration.confirm(confirmationCode);
  }

  @Post('registration-email-resending')
  @HttpCode(202)
  async resend(@Body() body: unknown, @Req() request: RegistrationRequest): Promise<{ ok: true }> {
    this.limiter.check(`resend:${requestKey(request)}`, 10);
    const { email } = validateEmailResend(body);
    await this.registration.resend(email);
    return { ok: true };
  }
}
