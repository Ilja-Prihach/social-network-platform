import { sql } from 'drizzle-orm';
import { REACTION_EMOJIS } from '../../shared/reaction-emoji';
import {
  boolean,
  check,
  date,
  index,
  inet,
  integer,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uniqueIndex,
  uuid,
  type AnyPgColumn,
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

export const googleIdentities = pgTable('google_identities', {
  sub: text('sub').primaryKey(),
  accountId: uuid('account_id').notNull().references(() => accounts.id, { onDelete: 'restrict' }),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
}, table => [
  uniqueIndex('google_identities_account_unique').on(table.accountId),
  check('google_identities_sub_valid', sql`char_length(${table.sub}) BETWEEN 1 AND 255 AND ${table.sub} !~ '[[:space:][:cntrl:]]'`),
]);

export const googleOAuthIntents = pgTable('google_oauth_intents', {
  id: uuid('id').defaultRandom().primaryKey(),
  stateHash: text('state_hash').notNull(),
  browserHash: text('browser_hash').notNull(),
  nonceHash: text('nonce_hash').notNull(),
  codeVerifier: text('code_verifier'),
  locale: text('locale').notNull(),
  phase: text('phase').default('authorization').notNull(),
  googleSub: text('google_sub'),
  googleEmail: text('google_email'),
  accountId: uuid('account_id').references(() => accounts.id, { onDelete: 'restrict' }),
  linkAttempts: integer('link_attempts').default(0).notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  expiresAt: timestamp('expires_at', { withTimezone: true }).default(sql`now() + interval '10 minutes'`).notNull(),
  consumedAt: timestamp('consumed_at', { withTimezone: true }),
}, table => [
  uniqueIndex('google_oauth_state_unique').on(table.stateHash),
  uniqueIndex('google_oauth_browser_unique').on(table.browserHash),
  index('google_oauth_expiry_idx').on(table.expiresAt),
  check('google_oauth_hashes_valid', sql`${table.stateHash} ~ '^[0-9a-f]{64}$' AND ${table.browserHash} ~ '^[0-9a-f]{64}$' AND ${table.nonceHash} ~ '^[0-9a-f]{64}$'`),
  check('google_oauth_locale_valid', sql`${table.locale} IN ('en','ru','fr','es','it','he')`),
  check('google_oauth_expiry_valid', sql`${table.expiresAt} > ${table.createdAt}`),
  check('google_oauth_consume_valid', sql`${table.consumedAt} IS NULL OR ${table.consumedAt} >= ${table.createdAt}`),
  check('google_oauth_verifier_valid', sql`${table.codeVerifier} IS NULL OR ${table.codeVerifier} ~ '^[A-Za-z0-9._~-]{43,128}$'`),
  check('google_oauth_claims_valid', sql`(${table.googleSub} IS NULL OR (char_length(${table.googleSub}) BETWEEN 1 AND 255 AND ${table.googleSub} !~ '[[:space:][:cntrl:]]')) AND (${table.googleEmail} IS NULL OR (${table.googleEmail} <> '' AND ${table.googleEmail}=btrim(${table.googleEmail})))`),
  check('google_oauth_attempts_valid', sql`${table.linkAttempts} BETWEEN 0 AND 5 AND (${table.phase}='link' OR ${table.linkAttempts}=0)`),
  check('google_oauth_phase_valid', sql`
    (${table.phase}='authorization' AND ${table.consumedAt} IS NULL AND ${table.codeVerifier} IS NOT NULL AND ${table.googleSub} IS NULL AND ${table.googleEmail} IS NULL AND ${table.accountId} IS NULL)
    OR (${table.phase}='exchanging' AND ${table.consumedAt} IS NOT NULL AND ${table.codeVerifier} IS NULL AND ${table.googleSub} IS NULL AND ${table.googleEmail} IS NULL AND ${table.accountId} IS NULL)
    OR (${table.phase}='link' AND ${table.consumedAt} IS NOT NULL AND ${table.codeVerifier} IS NULL AND ${table.googleSub} IS NOT NULL AND ${table.googleEmail} IS NOT NULL AND ${table.accountId} IS NOT NULL)
  `),
]);

export const conversations = pgTable('conversations', {
  id: uuid('id').defaultRandom().primaryKey(),
  kind: text('kind').notNull(),
  title: text('title'),
  ownerAccountId: uuid('owner_account_id').references(() => accounts.id, { onDelete:'restrict' }),
  avatarUploadId: uuid('avatar_upload_id').references(():AnyPgColumn => messageUploads.id, { onDelete:'restrict' }),
  createdByAccountId: uuid('created_by_account_id').references(() => accounts.id, { onDelete:'restrict' }),
  clientGroupId: uuid('client_group_id'),
  originalCreateHash: text('original_create_hash'),
  version: integer('version').notNull().default(0),
  createdAt: timestamp('created_at',{withTimezone:true}).notNull().defaultNow(),
  deletedAt: timestamp('deleted_at',{withTimezone:true}),
}, table => [
  uniqueIndex('conversations_creator_attempt_unique').on(table.createdByAccountId,table.clientGroupId),
  check('conversations_version_nonnegative',sql`${table.version} >= 0`),
  check('conversations_kind_shape',sql`(${table.kind}='direct' AND ${table.title} IS NULL AND ${table.ownerAccountId} IS NULL AND ${table.avatarUploadId} IS NULL AND ${table.createdByAccountId} IS NULL AND ${table.clientGroupId} IS NULL AND ${table.originalCreateHash} IS NULL) OR (${table.kind}='group' AND ${table.title} IS NOT NULL AND char_length(btrim(${table.title})) BETWEEN 1 AND 100 AND ${table.ownerAccountId} IS NOT NULL AND ${table.createdByAccountId} IS NOT NULL AND ${table.clientGroupId} IS NOT NULL AND ${table.originalCreateHash} IS NOT NULL)`),
]);

export const conversationMembers = pgTable('conversation_members',{
  conversationId: uuid('conversation_id').notNull().references(() => conversations.id,{onDelete:'cascade'}),
  accountId: uuid('account_id').notNull().references(() => accounts.id,{onDelete:'restrict'}),
  joinedAt: timestamp('joined_at',{withTimezone:true}).notNull().defaultNow(),
  leftAt: timestamp('left_at',{withTimezone:true}),
  epoch: integer('epoch').notNull().default(1),
},table=>[
  primaryKey({columns:[table.conversationId,table.accountId]}),
  index('conversation_members_account_active_idx').on(table.accountId,table.conversationId).where(sql`${table.leftAt} IS NULL`),
  check('conversation_members_epoch_positive',sql`${table.epoch}>0`),
]);
// Owner -> membership deferred FK is maintained by migration SQL (cyclic insert).

export const directConversations = pgTable(
  'direct_conversations',
  {
    id: uuid('id').defaultRandom().primaryKey().references(() => conversations.id,{onDelete:'restrict'}),
    firstAccountId: uuid('first_account_id')
      .notNull()
      .references(() => accounts.id, { onDelete: 'restrict' }),
    secondAccountId: uuid('second_account_id')
      .notNull()
      .references(() => accounts.id, { onDelete: 'restrict' }),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    check(
      'direct_conversations_ordered_pair',
      sql`${table.firstAccountId} < ${table.secondAccountId}`,
    ),
    uniqueIndex('direct_conversations_pair_unique').on(table.firstAccountId, table.secondAccountId),
    index('direct_conversations_second_account_idx').on(table.secondAccountId),
  ],
);

export const conversationPreferences = pgTable('conversation_preferences', {
  accountId: uuid('account_id').notNull().references(() => accounts.id, { onDelete: 'cascade' }),
  conversationId: uuid('conversation_id').notNull().references(() => conversations.id, { onDelete: 'cascade' }),
  hiddenAt: timestamp('hidden_at', { withTimezone: true }),
  muteUntil: timestamp('mute_until', { withTimezone: true }),
  mutedForever: boolean('muted_forever').notNull().default(false),
  pinnedAt: timestamp('pinned_at', { withTimezone: true }),
}, table => [primaryKey({ columns: [table.accountId, table.conversationId] }),
  check('conversation_preferences_mute_consistent', sql`NOT ${table.mutedForever} OR ${table.muteUntil} IS NULL`)]);

export const messages = pgTable(
  'messages',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    conversationId: uuid('conversation_id')
      .notNull()
      .references(() => conversations.id, { onDelete: 'restrict' }),
    authorId: uuid('author_id')
      .notNull()
      .references(() => accounts.id, { onDelete: 'restrict' }),
    clientMessageId: uuid('client_message_id').notNull(),
    text: text('text'),
    originalTextHash: text('original_text_hash').notNull(),
    originalAttachmentsHash: text('original_attachments_hash').notNull().default('e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855'),
    replyToId: uuid('reply_to_id').references((): AnyPgColumn => messages.id, { onDelete: 'restrict' }),
    forwardSourceId: uuid('forward_source_id').references((): AnyPgColumn => messages.id, { onDelete: 'restrict' }),
    forwardAuthorProfileId: integer('forward_author_profile_id').references((): AnyPgColumn => profiles.publicId, { onDelete: 'restrict' }),
    forwardAuthorName: text('forward_author_name'),
    editedAt: timestamp('edited_at', { withTimezone: true }),
    deletedAt: timestamp('deleted_at', { withTimezone: true }),
    version: integer('version').default(0).notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('messages_author_attempt_unique').on(table.authorId, table.clientMessageId),
    index('messages_history_idx').on(table.conversationId, table.createdAt, table.id),
    check('messages_text_length', sql`char_length(${table.text}) BETWEEN 0 AND 10000`),
    check(
      'messages_lifecycle_shape',
      sql`(${table.deletedAt} IS NULL AND ${table.text} IS NOT NULL) OR (${table.deletedAt} IS NOT NULL AND ${table.text} IS NULL)`,
    ),
    check('messages_forward_author_shape', sql`(${table.forwardAuthorProfileId} IS NULL AND ${table.forwardAuthorName} IS NULL) OR (${table.forwardAuthorProfileId} IS NOT NULL AND ${table.forwardAuthorName} IS NOT NULL AND ${table.forwardSourceId} IS NOT NULL)`),
    check('messages_version_nonnegative', sql`${table.version} >= 0`),
    check('messages_text_nonblank', sql`${table.text} ~ '[^[:space:]]' OR ${table.originalAttachmentsHash} <> 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855'`),
  ],
);

export const messageUploads = pgTable('message_uploads', {
  id: uuid('id').primaryKey(),
  ownerId: uuid('owner_id').notNull().references(() => accounts.id, { onDelete: 'restrict' }),
  conversationId: uuid('conversation_id').notNull().references(() => conversations.id, { onDelete: 'restrict' }),
  filename: text('filename').notNull(),
  expectedSize: integer('expected_size').notNull(),
  ready: boolean('ready').notNull().default(false),
  kind: text('kind'),
  mimeType: text('mime_type'),
  fileSize: integer('file_size'),
  width: integer('width'),
  height: integer('height'),
  durationMs: integer('duration_ms'),
  waveform: integer('waveform').array(),
  claimedAt: timestamp('claimed_at', { withTimezone: true }),
  expiresAt: timestamp('expires_at', { withTimezone: true }).notNull().default(sql`now()+interval '24 hours'`),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
}, table => [index('message_uploads_owner_expiry_idx').on(table.ownerId,table.expiresAt),
  check('message_uploads_expected_size', sql`${table.expectedSize} BETWEEN 1 AND 104857600`),
  check('message_uploads_filename', sql`char_length(${table.filename}) BETWEEN 1 AND 200`),
  check('message_uploads_ready_shape', sql`NOT ${table.ready} OR (${table.kind} IN ('image','video','file','voice') AND ${table.mimeType} IS NOT NULL AND ${table.fileSize} BETWEEN 1 AND CASE WHEN ${table.kind}='video' THEN 104857600 ELSE 20971520 END AND (${table.kind}<>'voice' OR ${table.durationMs} IS NOT NULL))`),
  check('message_uploads_duration', sql`${table.durationMs} IS NULL OR (${table.kind} IS NOT DISTINCT FROM 'voice' AND ${table.durationMs} BETWEEN 1 AND 300000)`),
  check('message_uploads_waveform', sql`${table.waveform} IS NULL OR (${table.filename} ~* '[.](weba|m4a)$' AND cardinality(${table.waveform})=64 AND array_ndims(${table.waveform})=1 AND array_position(${table.waveform},NULL) IS NULL AND 0<=ALL(${table.waveform}) AND 1000>=ALL(${table.waveform}))`),
  check('message_uploads_voice_media', sql`NOT ${table.ready} OR ${table.kind} IS DISTINCT FROM 'voice' OR (${table.mimeType} IN ('audio/webm','audio/mp4') AND ${table.width} IS NULL AND ${table.height} IS NULL)`),
]);

export const messageAttachments = pgTable('message_attachments', {
  id: uuid('id').defaultRandom().primaryKey(),
  messageId: uuid('message_id').notNull().references(() => messages.id, { onDelete: 'restrict' }),
  uploadId: uuid('upload_id').notNull().references(() => messageUploads.id, { onDelete: 'restrict' }),
  position: integer('position').notNull(),
}, table => [uniqueIndex('message_attachments_order_unique').on(table.messageId,table.position),
  uniqueIndex('message_attachments_upload_unique').on(table.messageId,table.uploadId),
  index('message_attachments_upload_idx').on(table.uploadId),
  check('message_attachments_position', sql`${table.position} BETWEEN 0 AND 9`),
]);

export const conversationMessagePins = pgTable('conversation_message_pins', {
  messageId: uuid('message_id').primaryKey().references(() => messages.id, { onDelete: 'cascade' }),
  conversationId: uuid('conversation_id').notNull().references(() => conversations.id, { onDelete: 'cascade' }),
  pinnedBy: uuid('pinned_by').notNull().references(() => accounts.id, { onDelete: 'cascade' }),
  pinnedAt: timestamp('pinned_at', { withTimezone: true }).defaultNow().notNull(),
}, table => [index('conversation_message_pins_page_idx').on(table.conversationId,table.pinnedAt,table.messageId)]);

export const messageReactions = pgTable('message_reactions', {
  messageId: uuid('message_id').notNull().references(() => messages.id, { onDelete: 'restrict' }),
  accountId: uuid('account_id').notNull().references(() => accounts.id, { onDelete: 'restrict' }),
  emoji: text('emoji').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
}, (table) => [
  primaryKey({ columns: [table.messageId, table.accountId] }),
  index('message_reactions_emoji_actor_idx').on(table.messageId, table.emoji, table.accountId),
  check('message_reactions_emoji_length', sql`char_length(${table.emoji}) BETWEEN 1 AND 64`),
]);

export const messageHides = pgTable(
  'message_hides',
  {
    messageId: uuid('message_id')
      .notNull()
      .references(() => messages.id, { onDelete: 'restrict' }),
    accountId: uuid('account_id')
      .notNull()
      .references(() => accounts.id, { onDelete: 'restrict' }),
  },
  (table) => [
    primaryKey({ columns: [table.messageId, table.accountId] }),
    index('message_hides_account_idx').on(table.accountId, table.messageId),
  ],
);

export const messageReceipts = pgTable(
  'message_receipts',
  {
    messageId: uuid('message_id')
      .notNull()
      .references(() => messages.id, { onDelete: 'restrict' }),
    recipientId: uuid('recipient_id')
      .notNull()
      .references(() => accounts.id, { onDelete: 'restrict' }),
    deliveredAt: timestamp('delivered_at', { withTimezone: true }),
    readAt: timestamp('read_at', { withTimezone: true }),
  },
  (table) => [
    primaryKey({ columns: [table.messageId, table.recipientId] }),
    index('message_receipts_pending_idx')
      .on(table.recipientId, table.messageId)
      .where(sql`${table.deliveredAt} IS NULL`),
    index('message_receipts_unread_idx')
      .on(table.recipientId, table.messageId)
      .where(sql`${table.readAt} IS NULL`),
    check(
      'message_receipts_read_delivered',
      sql`${table.readAt} IS NULL OR (${table.deliveredAt} IS NOT NULL AND ${table.readAt} >= ${table.deliveredAt})`,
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

export const passwordRecoveries = pgTable(
  'password_recoveries',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    accountId: uuid('account_id')
      .notNull()
      .references(() => accounts.id, { onDelete: 'restrict' }),
    email: text('email').notNull(),
    tokenHash: text('token_hash').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    consumedAt: timestamp('consumed_at', { withTimezone: true }),
    revokedAt: timestamp('revoked_at', { withTimezone: true }),
  },
  (table) => [
    uniqueIndex('password_recoveries_token_unique').on(table.tokenHash),
    index('password_recoveries_account_idx').on(table.accountId),
    index('password_recoveries_expiry_idx').on(table.expiresAt),
    check('password_recoveries_hash_format', sql`${table.tokenHash} ~ '^[0-9a-f]{64}$'`),
    check(
      'password_recoveries_email_trimmed',
      sql`${table.email} <> '' AND ${table.email} !~ '^[[:space:]]|[[:space:]]$'`,
    ),
    check('password_recoveries_expiry', sql`${table.expiresAt} > ${table.createdAt}`),
    check(
      'password_recoveries_consumed',
      sql`${table.consumedAt} IS NULL OR ${table.consumedAt} >= ${table.createdAt}`,
    ),
    check(
      'password_recoveries_revoked',
      sql`${table.revokedAt} IS NULL OR ${table.revokedAt} >= ${table.createdAt}`,
    ),
  ],
);

export const passwordRecoveryMailOutbox = pgTable(
  'password_recovery_mail_outbox',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    recoveryId: uuid('recovery_id')
      .notNull()
      .references(() => passwordRecoveries.id, { onDelete: 'restrict' }),
    encryptedPayload: text('encrypted_payload').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    nextAttemptAt: timestamp('next_attempt_at', { withTimezone: true }).defaultNow().notNull(),
    lockedUntil: timestamp('locked_until', { withTimezone: true }),
    deliveredAt: timestamp('delivered_at', { withTimezone: true }),
    attempts: integer('attempts').default(0).notNull(),
  },
  (table) => [
    uniqueIndex('password_recovery_mail_outbox_recovery_unique').on(table.recoveryId),
    index('password_recovery_mail_outbox_pending_idx')
      .on(table.nextAttemptAt)
      .where(sql`${table.deliveredAt} IS NULL`),
    check('password_recovery_mail_outbox_attempts_nonnegative', sql`${table.attempts} >= 0`),
    check('password_recovery_mail_outbox_payload_nonempty', sql`length(${table.encryptedPayload}) > 0`),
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

export const profiles = pgTable(
  'profiles',
  {
    publicId: integer('public_id').generatedAlwaysAsIdentity().notNull(),
    accountId: uuid('account_id')
      .primaryKey()
      .references(() => accounts.id, { onDelete: 'restrict' }),
    userName: text('user_name').notNull(),
    usernameSetupRequired: boolean('username_setup_required').default(false).notNull(),
    avatarUploadId: uuid('avatar_upload_id').references(() => postImageUploads.id, {
      onDelete: 'restrict',
    }),
    firstName: text('first_name').default('').notNull(),
    lastName: text('last_name').default('').notNull(),
    country: text('country'),
    city: text('city'),
    region: text('region').default('').notNull(),
    dateOfBirth: date('date_of_birth', { mode: 'string' }),
    aboutMe: text('about_me').default('').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('profiles_avatar_upload_unique').on(table.avatarUploadId),
    uniqueIndex('profiles_public_id_unique').on(table.publicId),
    check('profiles_public_id_positive', sql`${table.publicId} > 0`),
    uniqueIndex('profiles_username_unique').on(sql`lower(${table.userName})`),
    check('profiles_username_format', sql`${table.userName} ~ '^[A-Za-z0-9_]{3,30}$'`),
    check('profiles_about_me_length', sql`char_length(${table.aboutMe}) <= 200`),
    check(
      'profiles_city_requires_country',
      sql`${table.city} IS NULL OR ${table.country} IS NOT NULL`,
    ),
  ],
);

export const postImageUploads = pgTable(
  'post_image_uploads',
  {
    // The upload ID also identifies its file; never use a client-supplied filename as a path.
    id: uuid('id').defaultRandom().primaryKey(),
    accountId: uuid('account_id')
      .notNull()
      .references(() => accounts.id, { onDelete: 'restrict' }),
    mimeType: text('mime_type').notNull(),
    fileSize: integer('file_size').notNull(),
    width: integer('width').notNull(),
    height: integer('height').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    expiresAt: timestamp('expires_at', { withTimezone: true }).default(
      sql`now() + interval '30 days'`,
    ),
  },
  (table) => [
    index('post_image_uploads_expiry_idx').on(table.expiresAt),
    check(
      'post_image_uploads_mime_type',
      sql`${table.mimeType} IN ('image/jpeg', 'image/png', 'image/webp')`,
    ),
    check('post_image_uploads_file_size_positive', sql`${table.fileSize} > 0`),
    check(
      'post_image_uploads_dimensions_positive',
      sql`${table.width} > 0 AND ${table.height} > 0`,
    ),
    check('post_image_uploads_expiry', sql`${table.expiresAt} > ${table.createdAt}`),
  ],
);

export const posts = pgTable(
  'posts',
  {
    id: integer('id').primaryKey().generatedAlwaysAsIdentity(),
    accountId: uuid('account_id')
      .notNull()
      .references(() => accounts.id, { onDelete: 'restrict' }),
    description: text('description').notNull(),
    location: text('location').default('').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('posts_account_created_idx').on(table.accountId, table.createdAt, table.id),
    index('posts_created_idx').on(table.createdAt, table.id),
    check('posts_id_positive', sql`${table.id} > 0`),
    check(
      'posts_description_length',
      sql`char_length(${table.description}) BETWEEN 1 AND 500 AND ${table.description} ~ '[^[:space:]]'`,
    ),
    check('posts_dates', sql`${table.updatedAt} >= ${table.createdAt}`),
  ],
);

export const userSavedPosts = pgTable('user_saved_posts', {
  accountId: uuid('account_id').notNull().references(() => accounts.id, { onDelete: 'cascade' }),
  postId: integer('post_id').notNull().references(() => posts.id, { onDelete: 'cascade' }),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
}, (table) => [
  primaryKey({ columns: [table.accountId, table.postId] }),
  index('user_saved_posts_account_created_idx').on(table.accountId, table.createdAt, table.postId),
]);

export const postLikes = pgTable(
  'post_likes',
  {
    postId: integer('post_id')
      .notNull()
      .references(() => posts.id, { onDelete: 'cascade' }),
    accountId: uuid('account_id')
      .notNull()
      .references(() => accounts.id, { onDelete: 'restrict' }),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.postId, table.accountId] }),
    index('post_likes_post_created_idx').on(table.postId, table.createdAt, table.accountId),
  ],
);

export const postComments = pgTable(
  'post_comments',
  {
    id: integer('id').primaryKey().generatedAlwaysAsIdentity(),
    postId: integer('post_id')
      .notNull()
      .references(() => posts.id, { onDelete: 'cascade' }),
    accountId: uuid('account_id')
      .notNull()
      .references(() => accounts.id, { onDelete: 'restrict' }),
    requestId: uuid('request_id').notNull(),
    requestHash: text('request_hash').notNull(),
    rootId: integer('root_id').references((): AnyPgColumn => postComments.id),
    replyToId: integer('reply_to_id').references((): AnyPgColumn => postComments.id),
    text: text('text').notNull(),
    deletedAt: timestamp('deleted_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('post_comments_actor_request_unique').on(table.accountId, table.requestId),
    index('post_comments_post_created_idx').on(table.postId, table.createdAt, table.id),
    index('post_comments_root_created_idx').on(table.rootId, table.createdAt, table.id),
    check(
      'post_comments_reply_links',
      sql`(${table.rootId} IS NULL AND ${table.replyToId} IS NULL) OR (${table.rootId} IS NOT NULL AND ${table.replyToId} IS NOT NULL AND ${table.rootId} <> ${table.id} AND ${table.replyToId} <> ${table.id})`,
    ),
    check(
      'post_comments_text_length',
      sql`(${table.deletedAt} IS NULL AND char_length(${table.text}) BETWEEN 1 AND 2000 AND ${table.text} ~ '[^[:space:]]') OR (${table.deletedAt} IS NOT NULL AND ${table.text} = '')`,
    ),
    check('post_comments_request_hash', sql`${table.requestHash} ~ '^[0-9a-f]{64}$'`),
    check('post_comments_id_positive', sql`${table.id} > 0`),
  ],
);

export const postCommentReactions = pgTable(
  'post_comment_reactions',
  {
    commentId: integer('comment_id')
      .notNull()
      .references(() => postComments.id, { onDelete: 'cascade' }),
    accountId: uuid('account_id')
      .notNull()
      .references(() => accounts.id, { onDelete: 'restrict' }),
    emoji: text('emoji', { enum: REACTION_EMOJIS }).notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.commentId, table.accountId] }),
    check(
      'post_comment_reactions_emoji',
      sql`${table.emoji} IN (${sql.join(
        REACTION_EMOJIS.map((emoji) => sql.raw(`'${emoji}'`)),
        sql`, `,
      )})`,
    ),
  ],
);

export const userFollows = pgTable(
  'user_follows',
  {
    followerId: uuid('follower_id')
      .notNull()
      .references(() => accounts.id, { onDelete: 'restrict' }),
    followedId: uuid('followed_id')
      .notNull()
      .references(() => accounts.id, { onDelete: 'restrict' }),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.followerId, table.followedId] }),
    index('user_follows_followed_idx').on(table.followedId, table.followerId),
    check('user_follows_not_self', sql`${table.followerId} <> ${table.followedId}`),
  ],
);

export const notifications = pgTable(
  'notifications',
  {
    id: integer('id').primaryKey().generatedAlwaysAsIdentity(),
    kind: text('kind', {
      enum: ['post-like', 'follow', 'post-comment', 'comment-reply', 'comment-reaction', 'message'],
    })
      .default('post-like')
      .notNull(),
    recipientId: uuid('recipient_id')
      .notNull()
      .references(() => accounts.id, { onDelete: 'restrict' }),
    actorId: uuid('actor_id')
      .notNull()
      .references(() => accounts.id, { onDelete: 'restrict' }),
    postId: integer('post_id').references(() => posts.id, { onDelete: 'set null' }),
    commentId: integer('comment_id').references(() => postComments.id, { onDelete: 'set null' }),
    sourceCommentId: integer('source_comment_id').references(() => postComments.id, {
      onDelete: 'set null',
    }),
    messageId: uuid('message_id').references(() => messages.id, { onDelete: 'restrict' }),
    actorName: text('actor_name').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    readAt: timestamp('read_at', { withTimezone: true }),
  },
  (table) => [
    check(
      'notifications_kind',
      sql`${table.kind} IN ('post-like', 'follow', 'post-comment', 'comment-reply', 'comment-reaction', 'message')`,
    ),
    check(
      'notifications_follow_without_post',
      sql`${table.kind} <> 'follow' OR ${table.postId} IS NULL`,
    ),
    uniqueIndex('notifications_actor_post_unique')
      .on(table.actorId, table.postId)
      .where(sql`${table.kind} = 'post-like'`),
    uniqueIndex('notifications_actor_comment_reaction_unique')
      .on(table.actorId, table.commentId)
      .where(sql`${table.kind} = 'comment-reaction'`),
    uniqueIndex('notifications_message_recipient_unique')
      .on(table.messageId, table.recipientId)
      .where(sql`${table.kind} = 'message'`),
    check(
      'notifications_message_shape',
      sql`(${table.kind} = 'message') = (${table.messageId} IS NOT NULL) AND (${table.kind} <> 'message' OR (${table.postId} IS NULL AND ${table.commentId} IS NULL AND ${table.sourceCommentId} IS NULL))`,
    ),
    index('notifications_recipient_created_idx').on(table.recipientId, table.createdAt, table.id),
    index('notifications_recipient_unread_idx')
      .on(table.recipientId)
      .where(sql`${table.readAt} IS NULL`),
    check('notifications_id_positive', sql`${table.id} > 0`),
    check('notifications_foreign_actor', sql`${table.actorId} <> ${table.recipientId}`),
    check('notifications_actor_name_length', sql`char_length(${table.actorName}) BETWEEN 3 AND 30`),
    check(
      'notifications_read_date',
      sql`${table.readAt} IS NULL OR ${table.readAt} >= ${table.createdAt}`,
    ),
  ],
);

export const postImages = pgTable(
  'post_images',
  {
    uploadId: uuid('upload_id')
      .primaryKey()
      .references(() => postImageUploads.id, { onDelete: 'restrict' }),
    postId: integer('post_id')
      .notNull()
      .references(() => posts.id, { onDelete: 'restrict' }),
    position: integer('position').notNull(),
  },
  (table) => [
    uniqueIndex('post_images_position_unique').on(table.postId, table.position),
    check('post_images_position_range', sql`${table.position} >= 0 AND ${table.position} < 10`),
  ],
);

export const registrationMailOutbox = pgTable(
  'registration_mail_outbox',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    verificationId: uuid('verification_id')
      .notNull()
      .references(() => emailVerifications.id, { onDelete: 'restrict' }),
    encryptedPayload: text('encrypted_payload').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    nextAttemptAt: timestamp('next_attempt_at', { withTimezone: true }).defaultNow().notNull(),
    lockedUntil: timestamp('locked_until', { withTimezone: true }),
    deliveredAt: timestamp('delivered_at', { withTimezone: true }),
    attempts: integer('attempts').default(0).notNull(),
  },
  (table) => [
    uniqueIndex('registration_mail_outbox_verification_unique').on(table.verificationId),
    index('registration_mail_outbox_pending_idx')
      .on(table.nextAttemptAt)
      .where(sql`${table.deliveredAt} IS NULL`),
    check('registration_mail_outbox_attempts_nonnegative', sql`${table.attempts} >= 0`),
    check('registration_mail_outbox_payload_nonempty', sql`length(${table.encryptedPayload}) > 0`),
  ],
);

export const pushPreferences = pgTable('push_preferences', {
  accountId: uuid('account_id').primaryKey().references(() => accounts.id, { onDelete: 'cascade' }),
  showPreview: boolean('show_preview').default(false).notNull(),
  version: integer('version').default(0).notNull(),
}, table => [check('push_preferences_version', sql`${table.version} >= 0`)]);

export const pushSubscriptions = pgTable('push_subscriptions', {
  id: uuid('id').defaultRandom().primaryKey(),
  accountId: uuid('account_id').notNull().references(() => accounts.id, { onDelete: 'cascade' }),
  sessionId: uuid('session_id').notNull().references(() => sessions.id, { onDelete: 'cascade' }),
  endpointHash: text('endpoint_hash').notNull(),
  endpoint: text('endpoint').notNull(),
  publicKey: text('public_key').notNull(),
  authKey: text('auth_key').notNull(),
  locale: text('locale').default('ru').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  revokedAt: timestamp('revoked_at', { withTimezone: true }),
}, table => [
  uniqueIndex('push_subscriptions_active_endpoint').on(table.endpointHash).where(sql`${table.revokedAt} IS NULL`),
  index('push_subscriptions_account').on(table.accountId),
  check('push_subscriptions_endpoint_hash', sql`${table.endpointHash} ~ '^[0-9a-f]{64}$'`),
  check('push_subscriptions_locale', sql`${table.locale} IN ('ru','en','fr','es','it','he')`),
]);

export const pushDeliveries = pgTable('push_deliveries', {
  id: uuid('id').defaultRandom().primaryKey(),
  noticeId: integer('notice_id').notNull().references(() => notifications.id, { onDelete: 'cascade' }),
  subscriptionId: uuid('subscription_id').notNull().references(() => pushSubscriptions.id, { onDelete: 'cascade' }),
  status: text('status').default('pending').notNull(),
  attempts: integer('attempts').default(0).notNull(),
  nextAttemptAt: timestamp('next_attempt_at', { withTimezone: true }).defaultNow().notNull(),
  leaseUntil: timestamp('lease_until', { withTimezone: true }),
  leaseToken: uuid('lease_token'),
  expiresAt: timestamp('expires_at', { withTimezone: true }).default(sql`now() + interval '5 minutes'`).notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
}, table => [
  uniqueIndex('push_deliveries_notice_device').on(table.noticeId, table.subscriptionId),
  index('push_deliveries_due').on(table.status, table.nextAttemptAt),
  check('push_deliveries_status', sql`${table.status} IN ('pending','leased','sent','cancelled','failed')`),
  check('push_deliveries_attempts', sql`${table.attempts} BETWEEN 0 AND 3`),
]);
