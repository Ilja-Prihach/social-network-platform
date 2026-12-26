CREATE TABLE "password_recoveries" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"account_id" uuid NOT NULL,
	"email" text NOT NULL,
	"token_hash" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"consumed_at" timestamp with time zone,
	"revoked_at" timestamp with time zone,
	CONSTRAINT "password_recoveries_hash_format" CHECK ("password_recoveries"."token_hash" ~ '^[0-9a-f]{64}$'),
	CONSTRAINT "password_recoveries_email_trimmed" CHECK ("password_recoveries"."email" <> '' AND "password_recoveries"."email" !~ '^[[:space:]]|[[:space:]]$'),
	CONSTRAINT "password_recoveries_expiry" CHECK ("password_recoveries"."expires_at" > "password_recoveries"."created_at"),
	CONSTRAINT "password_recoveries_consumed" CHECK ("password_recoveries"."consumed_at" IS NULL OR "password_recoveries"."consumed_at" >= "password_recoveries"."created_at"),
	CONSTRAINT "password_recoveries_revoked" CHECK ("password_recoveries"."revoked_at" IS NULL OR "password_recoveries"."revoked_at" >= "password_recoveries"."created_at")
);
--> statement-breakpoint
CREATE TABLE "password_recovery_mail_outbox" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"recovery_id" uuid NOT NULL,
	"encrypted_payload" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"next_attempt_at" timestamp with time zone DEFAULT now() NOT NULL,
	"locked_until" timestamp with time zone,
	"delivered_at" timestamp with time zone,
	"attempts" integer DEFAULT 0 NOT NULL,
	CONSTRAINT "password_recovery_mail_outbox_attempts_nonnegative" CHECK ("password_recovery_mail_outbox"."attempts" >= 0),
	CONSTRAINT "password_recovery_mail_outbox_payload_nonempty" CHECK (length("password_recovery_mail_outbox"."encrypted_payload") > 0)
);
--> statement-breakpoint
ALTER TABLE "password_recoveries" ADD CONSTRAINT "password_recoveries_account_id_accounts_id_fk" FOREIGN KEY ("account_id") REFERENCES "public"."accounts"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "password_recovery_mail_outbox" ADD CONSTRAINT "password_recovery_mail_outbox_recovery_id_password_recoveries_id_fk" FOREIGN KEY ("recovery_id") REFERENCES "public"."password_recoveries"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "password_recoveries_token_unique" ON "password_recoveries" USING btree ("token_hash");--> statement-breakpoint
CREATE INDEX "password_recoveries_account_idx" ON "password_recoveries" USING btree ("account_id");--> statement-breakpoint
CREATE INDEX "password_recoveries_expiry_idx" ON "password_recoveries" USING btree ("expires_at");--> statement-breakpoint
CREATE UNIQUE INDEX "password_recovery_mail_outbox_recovery_unique" ON "password_recovery_mail_outbox" USING btree ("recovery_id");--> statement-breakpoint
CREATE INDEX "password_recovery_mail_outbox_pending_idx" ON "password_recovery_mail_outbox" USING btree ("next_attempt_at") WHERE "password_recovery_mail_outbox"."delivered_at" IS NULL;