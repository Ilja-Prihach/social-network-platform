import { Injectable } from '@nestjs/common';
import { AccountsRepository } from './accounts.repository';
import type { PendingAccount } from './accounts.repository';
import { PasswordHasher } from './password-hasher';

export interface RegisterAccountCommand {
  email: string;
  password: string;
}

@Injectable()
export class RegistrationService {
  constructor(
    private readonly accounts: AccountsRepository,
    private readonly passwords: PasswordHasher,
  ) {}

  // Internal use case: the public DTO's email syntax/password policy and mail flow come next.
  async register(command: RegisterAccountCommand): Promise<PendingAccount> {
    if (
      typeof command.email !== 'string' ||
      !command.email ||
      command.email.trim() !== command.email ||
      /[\r\n\t\0]/.test(command.email)
    ) {
      throw new Error(
        'Email must be nonempty and contain no surrounding whitespace or control characters',
      );
    }
    const passwordHash = await this.passwords.hash(command.password);
    return this.accounts.createWithPassword(command.email, passwordHash);
  }
}
