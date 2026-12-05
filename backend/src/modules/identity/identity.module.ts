import { Module } from '@nestjs/common';
import type { DynamicModule } from '@nestjs/common';
import type { RegistrationConfig } from '../../config/env';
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
import { NotificationEventsModule } from '../notifications/notification-events.module';
import { FollowsService } from '../follows/follows.service';

@Module({})
export class IdentityModule {
  static register(config?: RegistrationConfig, webOrigin?: string): DynamicModule {
    return {
      module: IdentityModule,
      imports: [NotificationEventsModule],
      providers: [
        AccountsRepository,
        PasswordHasher,
        RegistrationService,
        SessionsService,
        ProfilesService,
        FollowsService,
        { provide: SESSION_ORIGIN, useValue: webOrigin ?? config?.webUrl ?? null },
        VerificationTokens,
        RegistrationMailWorker,
        RegistrationLimiter,
        { provide: REGISTRATION_CONFIG, useValue: config ?? null },
      ],
      controllers: [RegistrationController, SessionsController, ProfilesController],
      exports: [RegistrationService, SessionsService, ProfilesService, SESSION_ORIGIN],
    };
  }
}
