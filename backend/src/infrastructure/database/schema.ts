import { sql } from 'drizzle-orm';
import {
  check,
  index,
  inet,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';

export const accounts = pgTable(
  'accounts',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    email: text('email').notNull(),
    emailVerifiedAt: timestamp('email_verified_at', { withTimezone: true }),
    blockedAt: timestamp('blocked_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    // Preserve the local part, including quoted @ characters; only fold the final domain.
    uniqueIndex('accounts_email_unique').on(
      sql`regexp_replace(${table.email}, '@[^@]*$', '')`,
      sql`lower(substring(${table.email} from '[^@]*$'))`,
    ),
    check(
      'accounts_email_trimmed',
      sql`${table.email} <> '' AND ${table.email} !~ '^[[:space:]]|[[:space:]]$'`,
    ),
  ],
);

export const passwordCredentials = pgTable(
  'password_credentials',
  {
    accountId: uuid('account_id')
      .primaryKey()
      .references(() => accounts.id, { onDelete: 'restrict' }),
    passwordHash: text('password_hash').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    check('password_credentials_hash_nonempty', sql`${table.passwordHash} ~ '[^[:space:]]'`),
    check('password_credentials_dates', sql`${table.updatedAt} >= ${table.createdAt}`),
  ],
);

export const emailVerifications = pgTable(
  'email_verifications',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    accountId: uuid('account_id')
      .notNull()
      .references(() => accounts.id, { onDelete: 'restrict' }),
    // Bind a confirmation to the address that was requested, even if the account changes later.
    email: text('email').notNull(),
    tokenHash: text('token_hash').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    consumedAt: timestamp('consumed_at', { withTimezone: true }),
    revokedAt: timestamp('revoked_at', { withTimezone: true }),
  },
  (table) => [
    uniqueIndex('email_verifications_token_unique').on(table.tokenHash),
    index('email_verifications_account_idx').on(table.accountId),
    index('email_verifications_expiry_idx').on(table.expiresAt),
    check('email_verifications_hash_format', sql`${table.tokenHash} ~ '^[0-9a-f]{64}$'`),
    check(
      'email_verifications_email_trimmed',
      sql`${table.email} <> '' AND ${table.email} !~ '^[[:space:]]|[[:space:]]$'`,
    ),
    check('email_verifications_expiry', sql`${table.expiresAt} > ${table.createdAt}`),
    check(
      'email_verifications_consumed',
      sql`${table.consumedAt} IS NULL OR ${table.consumedAt} >= ${table.createdAt}`,
    ),
    check(
      'email_verifications_revoked',
      sql`${table.revokedAt} IS NULL OR ${table.revokedAt} >= ${table.createdAt}`,
    ),
  ],
);

export const sessions = pgTable(
  'sessions',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    accountId: uuid('account_id')
      .notNull()
      .references(() => accounts.id, { onDelete: 'restrict' }),
    tokenHash: text('token_hash').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    lastActiveAt: timestamp('last_active_at', { withTimezone: true }).defaultNow().notNull(),
    expiresAt: timestamp('expires_at', { withTimezone: true })
      .default(sql`now() + interval '90 days'`)
      .notNull(),
    revokedAt: timestamp('revoked_at', { withTimezone: true }),
    ipAddress: inet('ip_address'),
    userAgent: text('user_agent'),
  },
  (table) => [
    uniqueIndex('sessions_token_unique').on(table.tokenHash),
    index('sessions_account_idx').on(table.accountId),
    index('sessions_expiry_idx').on(table.expiresAt),
    check('sessions_hash_format', sql`${table.tokenHash} ~ '^[0-9a-f]{64}$'`),
    check('sessions_activity', sql`${table.lastActiveAt} >= ${table.createdAt}`),
    check('sessions_expiry', sql`${table.expiresAt} > ${table.lastActiveAt}`),
    check(
      'sessions_revoked',
      sql`${table.revokedAt} IS NULL OR ${table.revokedAt} >= ${table.createdAt}`,
    ),
  ],
);
