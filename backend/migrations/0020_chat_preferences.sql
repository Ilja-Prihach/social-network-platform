CREATE TABLE "conversation_preferences" (
	"account_id" uuid NOT NULL,
	"conversation_id" uuid NOT NULL,
	"hidden_at" timestamp with time zone,
	"mute_until" timestamp with time zone,
	"muted_forever" boolean DEFAULT false NOT NULL,
	"pinned_at" timestamp with time zone,
	CONSTRAINT "conversation_preferences_account_id_conversation_id_pk" PRIMARY KEY("account_id","conversation_id"),
	CONSTRAINT "conversation_preferences_mute_consistent" CHECK (NOT "conversation_preferences"."muted_forever" OR "conversation_preferences"."mute_until" IS NULL)
);
--> statement-breakpoint
ALTER TABLE "conversation_preferences" ADD CONSTRAINT "conversation_preferences_account_id_accounts_id_fk" FOREIGN KEY ("account_id") REFERENCES "public"."accounts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "conversation_preferences" ADD CONSTRAINT "conversation_preferences_conversation_id_direct_conversations_id_fk" FOREIGN KEY ("conversation_id") REFERENCES "public"."direct_conversations"("id") ON DELETE cascade ON UPDATE no action;