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

@Module({})
export class IdentityModule {
  static register(config?: RegistrationConfig): DynamicModule {
    return {
      module: IdentityModule,
      providers: [
        AccountsRepository,
        PasswordHasher,
        RegistrationService,
        VerificationTokens,
        RegistrationMailWorker,
        RegistrationLimiter,
        { provide: REGISTRATION_CONFIG, useValue: config ?? null },
      ],
      controllers: [RegistrationController],
      exports: [RegistrationService],
    };
  }
}
