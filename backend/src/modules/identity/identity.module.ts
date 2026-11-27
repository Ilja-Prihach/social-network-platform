import { Module } from '@nestjs/common';
import { AccountsRepository } from './accounts.repository';
import { PasswordHasher } from './password-hasher';
import { RegistrationService } from './registration.service';

@Module({
  providers: [AccountsRepository, PasswordHasher, RegistrationService],
  exports: [RegistrationService],
})
export class IdentityModule {}
