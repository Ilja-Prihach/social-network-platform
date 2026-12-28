import { Body, Controller, Get, HttpCode, Inject, Post, Req, Res } from '@nestjs/common';
import { randomBytes } from 'node:crypto';
import type { IncomingHttpHeaders } from 'node:http';
import { GOOGLE_OAUTH_CONFIG, type GoogleOAuthConfig } from '../../config/google-oauth-config';
import { PublicHttpError } from '../../shared/public-http-error';
import { GoogleProvider } from './google-provider';
import { GoogleIntentsService, googleLocales, type GoogleLocale } from './google-intents.service';
import { GoogleSigninService } from './google-signin.service';
import { GoogleLinkService } from './google-link.service';
import { googleCookie, googleCookieName } from './google-http';
import { RegistrationLimiter } from './registration-limiter';
import { assertSessionMutation, readSessionSecret, sessionCookie, sessionCookieName } from './session-http';

interface Request {
  headers: IncomingHttpHeaders;
  originalUrl?: string;
  url: string;
  ip?: string;
  socket: { remoteAddress?: string };
}
interface Response {
  setHeader(name: string, value: string | string[]): void;
  redirect(status: number, url: string): void;
}

@Controller('api/v1/auth/google')
export class GoogleController {
  constructor(
    @Inject(GOOGLE_OAUTH_CONFIG) private readonly config: GoogleOAuthConfig | null,
    private readonly provider: GoogleProvider,
    private readonly intents: GoogleIntentsService,
    private readonly signin: GoogleSigninService,
    private readonly link: GoogleLinkService,
    private readonly limiter: RegistrationLimiter,
  ) {}

  private configured(response: Response): GoogleOAuthConfig {
    response.setHeader('Cache-Control', 'private, no-store');
    response.setHeader('Referrer-Policy', 'no-referrer');
    response.setHeader('X-Content-Type-Options', 'nosniff');
    if (!this.config) throw new PublicHttpError(503, 'GOOGLE_OAUTH_UNAVAILABLE', 'Google sign-in is unavailable');
    return this.config;
  }
  private browser(request: Request, origin: string) {
    return readSessionSecret(request.headers.cookie, googleCookieName(origin));
  }
  private metadata(request: Request) {
    return { ipAddress: request.ip ?? request.socket.remoteAddress, userAgent: request.headers['user-agent'] };
  }
  private limit(request: Request, action: string, count: number) {
    this.limiter.check(`google-${action}:${request.ip ?? request.socket.remoteAddress ?? 'unknown'}`, count);
  }

  @Post('start')
  @HttpCode(200)
  async start(@Body() body: unknown, @Req() request: Request, @Res({ passthrough: true }) response: Response) {
    const config = this.configured(response);
    assertSessionMutation(request.headers, config.webOrigin);
    this.limit(request, 'start', 10);
    const locale = (body as { locale?: unknown } | null)?.locale;
    if (!googleLocales.includes(locale as GoogleLocale)) throw new PublicHttpError(400, 'VALIDATION_ERROR', 'Choose a supported locale');
    const state = randomBytes(32).toString('base64url');
    const browser = randomBytes(32).toString('base64url');
    const authorization = await this.provider.createAuthorization(state);
    await this.intents.start(state, browser, authorization, locale as GoogleLocale, this.browser(request, config.webOrigin));
    response.setHeader('Set-Cookie', googleCookie(config.webOrigin, browser));
    return { authorizationUrl: authorization.authorizationUrl };
  }

  @Get('callback')
  async callback(@Req() request: Request, @Res() response: Response): Promise<void> {
    const config = this.configured(response);
    this.limit(request, 'callback', 30);
    const redirect = (locale: GoogleLocale, result: 'success' | 'link' | 'cancelled' | 'expired' | 'failed') => {
      response.redirect(302, `${config.webOrigin}/${locale}/oauth/google?result=${result}`);
    };
    const params = new URL(request.originalUrl ?? request.url, config.webOrigin).searchParams;
    const state = params.get('state') ?? '';
    const code = params.get('code');
    const error = params.get('error');
    if (params.getAll('state').length !== 1 || !/^[A-Za-z0-9_-]{43}$/.test(state) ||
      params.getAll('code').length > 1 || params.getAll('error').length > 1 ||
      (code === null) === (error === null) || (code !== null && !/^[\x21-\x7e]{1,4096}$/.test(code))) {
      redirect('en', 'failed');
      return;
    }
    let flow: Awaited<ReturnType<GoogleIntentsService['consume']>>;
    try { flow = await this.intents.consume(state, this.browser(request, config.webOrigin)); }
    catch (failure) { redirect('en', failure instanceof PublicHttpError ? 'expired' : 'failed'); return; }
    try {
      if (error !== null) {
        response.setHeader('Set-Cookie', googleCookie(config.webOrigin));
        redirect(flow.locale, error === 'access_denied' ? 'cancelled' : 'failed');
        return;
      }
      const identity = await this.provider.exchange(code!, flow.codeVerifier, flow.nonceHash);
      const previous = readSessionSecret(request.headers.cookie, sessionCookieName(config.webOrigin));
      const result = await this.signin.resolve(flow, identity, previous, this.metadata(request));
      if (result.kind === 'link') { redirect(flow.locale, 'link'); return; }
      response.setHeader('Set-Cookie', [googleCookie(config.webOrigin), sessionCookie(config.webOrigin, result.secret, result.expiresAt)]);
      redirect(flow.locale, 'success');
    } catch {
      response.setHeader('Set-Cookie', googleCookie(config.webOrigin));
      redirect(flow.locale, 'failed');
    }
  }

  @Get('link')
  async pending(@Req() request: Request, @Res({ passthrough: true }) response: Response) {
    const config = this.configured(response);
    this.limit(request, 'read-link', 30);
    const proof = await this.intents.readLink(this.browser(request, config.webOrigin));
    return { email: proof.email };
  }

  @Post('link')
  @HttpCode(204)
  async complete(@Body() body: unknown, @Req() request: Request, @Res({ passthrough: true }) response: Response): Promise<void> {
    const config = this.configured(response);
    assertSessionMutation(request.headers, config.webOrigin);
    this.limit(request, 'complete-link', 10);
    const password = (body as { password?: unknown } | null)?.password;
    if (typeof password !== 'string' || !password || Buffer.byteLength(password, 'utf8') > 1024 ||
      Buffer.from(password, 'utf8').toString('utf8') !== password) throw new PublicHttpError(400, 'VALIDATION_ERROR', 'Enter your account password');
    const result = await this.link.complete(this.browser(request, config.webOrigin), password,
      readSessionSecret(request.headers.cookie, sessionCookieName(config.webOrigin)), this.metadata(request));
    response.setHeader('Set-Cookie', [googleCookie(config.webOrigin), sessionCookie(config.webOrigin, result.secret, result.expiresAt)]);
  }
}
