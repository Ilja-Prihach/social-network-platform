CREATE TABLE "google_identities" (
	"sub" text PRIMARY KEY NOT NULL,
	"account_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "google_identities_sub_valid" CHECK (char_length("google_identities"."sub") BETWEEN 1 AND 255 AND "google_identities"."sub" !~ '[[:space:][:cntrl:]]')
);
--> statement-breakpoint
CREATE TABLE "google_oauth_intents" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"state_hash" text NOT NULL,
	"browser_hash" text NOT NULL,
	"nonce_hash" text NOT NULL,
	"code_verifier" text,
	"locale" text NOT NULL,
	"phase" text DEFAULT 'authorization' NOT NULL,
	"google_sub" text,
	"google_email" text,
	"account_id" uuid,
	"link_attempts" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"expires_at" timestamp with time zone DEFAULT now() + interval '10 minutes' NOT NULL,
	"consumed_at" timestamp with time zone,
	CONSTRAINT "google_oauth_hashes_valid" CHECK ("google_oauth_intents"."state_hash" ~ '^[0-9a-f]{64}$' AND "google_oauth_intents"."browser_hash" ~ '^[0-9a-f]{64}$' AND "google_oauth_intents"."nonce_hash" ~ '^[0-9a-f]{64}$'),
	CONSTRAINT "google_oauth_locale_valid" CHECK ("google_oauth_intents"."locale" IN ('en','ru','fr','es','it','he')),
	CONSTRAINT "google_oauth_expiry_valid" CHECK ("google_oauth_intents"."expires_at" > "google_oauth_intents"."created_at"),
	CONSTRAINT "google_oauth_consume_valid" CHECK ("google_oauth_intents"."consumed_at" IS NULL OR "google_oauth_intents"."consumed_at" >= "google_oauth_intents"."created_at"),
	CONSTRAINT "google_oauth_verifier_valid" CHECK ("google_oauth_intents"."code_verifier" IS NULL OR "google_oauth_intents"."code_verifier" ~ '^[A-Za-z0-9._~-]{43,128}$'),
	CONSTRAINT "google_oauth_claims_valid" CHECK (("google_oauth_intents"."google_sub" IS NULL OR (char_length("google_oauth_intents"."google_sub") BETWEEN 1 AND 255 AND "google_oauth_intents"."google_sub" !~ '[[:space:][:cntrl:]]')) AND ("google_oauth_intents"."google_email" IS NULL OR ("google_oauth_intents"."google_email" <> '' AND "google_oauth_intents"."google_email"=btrim("google_oauth_intents"."google_email")))),
	CONSTRAINT "google_oauth_attempts_valid" CHECK ("google_oauth_intents"."link_attempts" BETWEEN 0 AND 5 AND ("google_oauth_intents"."phase"='link' OR "google_oauth_intents"."link_attempts"=0)),
	CONSTRAINT "google_oauth_phase_valid" CHECK (
    ("google_oauth_intents"."phase"='authorization' AND "google_oauth_intents"."consumed_at" IS NULL AND "google_oauth_intents"."code_verifier" IS NOT NULL AND "google_oauth_intents"."google_sub" IS NULL AND "google_oauth_intents"."google_email" IS NULL AND "google_oauth_intents"."account_id" IS NULL)
    OR ("google_oauth_intents"."phase"='exchanging' AND "google_oauth_intents"."consumed_at" IS NOT NULL AND "google_oauth_intents"."code_verifier" IS NULL AND "google_oauth_intents"."google_sub" IS NULL AND "google_oauth_intents"."google_email" IS NULL AND "google_oauth_intents"."account_id" IS NULL)
    OR ("google_oauth_intents"."phase"='link' AND "google_oauth_intents"."consumed_at" IS NOT NULL AND "google_oauth_intents"."code_verifier" IS NULL AND "google_oauth_intents"."google_sub" IS NOT NULL AND "google_oauth_intents"."google_email" IS NOT NULL AND "google_oauth_intents"."account_id" IS NOT NULL)
  )
);
--> statement-breakpoint
ALTER TABLE "google_identities" ADD CONSTRAINT "google_identities_account_id_accounts_id_fk" FOREIGN KEY ("account_id") REFERENCES "public"."accounts"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "google_oauth_intents" ADD CONSTRAINT "google_oauth_intents_account_id_accounts_id_fk" FOREIGN KEY ("account_id") REFERENCES "public"."accounts"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "google_identities_account_unique" ON "google_identities" USING btree ("account_id");--> statement-breakpoint
CREATE UNIQUE INDEX "google_oauth_state_unique" ON "google_oauth_intents" USING btree ("state_hash");--> statement-breakpoint
CREATE UNIQUE INDEX "google_oauth_browser_unique" ON "google_oauth_intents" USING btree ("browser_hash");--> statement-breakpoint
CREATE INDEX "google_oauth_expiry_idx" ON "google_oauth_intents" USING btree ("expires_at");