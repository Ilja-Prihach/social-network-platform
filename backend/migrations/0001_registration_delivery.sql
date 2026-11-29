CREATE TABLE "profiles" (
	"account_id" uuid PRIMARY KEY NOT NULL,
	"user_name" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "profiles_username_format" CHECK ("profiles"."user_name" ~ '^[A-Za-z0-9_]{3,30}$')
);
--> statement-breakpoint
CREATE TABLE "registration_mail_outbox" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"verification_id" uuid NOT NULL,
	"encrypted_payload" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"next_attempt_at" timestamp with time zone DEFAULT now() NOT NULL,
	"locked_until" timestamp with time zone,
	"delivered_at" timestamp with time zone,
	"attempts" integer DEFAULT 0 NOT NULL,
	CONSTRAINT "registration_mail_outbox_attempts_nonnegative" CHECK ("registration_mail_outbox"."attempts" >= 0),
	CONSTRAINT "registration_mail_outbox_payload_nonempty" CHECK (length("registration_mail_outbox"."encrypted_payload") > 0)
);
--> statement-breakpoint
ALTER TABLE "profiles" ADD CONSTRAINT "profiles_account_id_accounts_id_fk" FOREIGN KEY ("account_id") REFERENCES "public"."accounts"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "registration_mail_outbox" ADD CONSTRAINT "registration_mail_outbox_verification_id_email_verifications_id_fk" FOREIGN KEY ("verification_id") REFERENCES "public"."email_verifications"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "profiles_username_unique" ON "profiles" USING btree (lower("user_name"));--> statement-breakpoint
CREATE UNIQUE INDEX "registration_mail_outbox_verification_unique" ON "registration_mail_outbox" USING btree ("verification_id");--> statement-breakpoint
CREATE INDEX "registration_mail_outbox_pending_idx" ON "registration_mail_outbox" USING btree ("next_attempt_at") WHERE "registration_mail_outbox"."delivered_at" IS NULL;