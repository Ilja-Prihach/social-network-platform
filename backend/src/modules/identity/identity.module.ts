import { PasswordRecoveryController } from './password-recovery.controller';
import { PasswordRecoveryService } from './password-recovery.service';
import { RecoveryCaptcha, RECOVERY_CAPTCHA, type RecoveryCaptchaConfig } from './recovery-captcha';
import { RecoveryTokens } from '../../infrastructure/mail/recovery-tokens';
import { RecoveryMailWorker } from '../../infrastructure/mail/recovery-mail.worker';
import { Module } from '@nestjs/common';
import type { DynamicModule } from '@nestjs/common';
import type { RegistrationConfig } from '../../config/env';
import { GOOGLE_OAUTH_CONFIG, type GoogleOAuthConfig } from '../../config/google-oauth-config';
import { GoogleController } from './google.controller';
import { GoogleProvider } from './google-provider';
import { GoogleIntentsService } from './google-intents.service';
import { GoogleSigninService } from './google-signin.service';
import { GoogleLinkService } from './google-link.service';
import { REGISTRATION_CONFIG } from '../../infrastructure/mail/registration-config';
import { VerificationTokens } from '../../infrastructure/mail/verification-tokens';
import { RegistrationMailWorker } from '../../infrastructure/mail/registration-mail.worker';
import { RegistrationController } from './registration.controller';
import { RegistrationLimiter } from './registration-limiter';
import { AccountsRepository } from './accounts.repository';
import { PasswordHasher } from './password-hasher';
import { RegistrationService } from './registration.service';
import { SessionsController } from './sessions.controller';
import { SessionsService } from './sessions.service';
import { SESSION_ORIGIN } from './session-http';
import { ProfilesController } from './profiles.controller';
import { ProfilesService } from './profiles.service';
import { UsernameSetupService } from './username-setup.service';
import { NotificationEventsModule } from '../notifications/notification-events.module';
import { FollowsService } from '../follows/follows.service';

@Module({})
export class IdentityModule {
  static register(
    config?: RegistrationConfig,
    webOrigin?: string,
    recoveryCaptcha?: RecoveryCaptchaConfig,
    googleOAuth?: GoogleOAuthConfig,
  ): DynamicModule {
    return {
      module: IdentityModule,
      imports: [NotificationEventsModule],
      providers: [
        { provide: GOOGLE_OAUTH_CONFIG, useValue: googleOAuth ?? null },
        GoogleProvider,
        GoogleIntentsService,
        GoogleSigninService,
        GoogleLinkService,
        PasswordRecoveryService,
        RecoveryCaptcha,
        RecoveryTokens,
        RecoveryMailWorker,
        { provide: RECOVERY_CAPTCHA, useValue: recoveryCaptcha ?? { required: false } },
        AccountsRepository,
        PasswordHasher,
        RegistrationService,
        SessionsService,
        ProfilesService,
        UsernameSetupService,
        FollowsService,
        { provide: SESSION_ORIGIN, useValue: webOrigin ?? config?.webUrl ?? null },
        VerificationTokens,
        RegistrationMailWorker,
        RegistrationLimiter,
        { provide: REGISTRATION_CONFIG, useValue: config ?? null },
      ],
      controllers: [
        GoogleController,
        PasswordRecoveryController,
        RegistrationController,
        SessionsController,
        ProfilesController,
      ],
      exports: [RegistrationService, SessionsService, ProfilesService, SESSION_ORIGIN],
    };
  }
}
