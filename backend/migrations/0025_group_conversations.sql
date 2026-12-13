CREATE TABLE "conversation_members" (
	"conversation_id" uuid NOT NULL,
	"account_id" uuid NOT NULL,
	"joined_at" timestamp with time zone DEFAULT now() NOT NULL,
	"left_at" timestamp with time zone,
	"epoch" integer DEFAULT 1 NOT NULL,
	CONSTRAINT "conversation_members_conversation_id_account_id_pk" PRIMARY KEY("conversation_id","account_id"),
	CONSTRAINT "conversation_members_epoch_positive" CHECK ("conversation_members"."epoch">0)
);
--> statement-breakpoint
CREATE TABLE "conversations" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"kind" text NOT NULL,
	"title" text,
	"owner_account_id" uuid,
	"avatar_upload_id" uuid,
	"created_by_account_id" uuid,
	"client_group_id" uuid,
	"original_create_hash" text,
	"version" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"deleted_at" timestamp with time zone,
	CONSTRAINT "conversations_version_nonnegative" CHECK ("conversations"."version" >= 0),
	CONSTRAINT "conversations_kind_shape" CHECK (("conversations"."kind"='direct' AND "conversations"."title" IS NULL AND "conversations"."owner_account_id" IS NULL AND "conversations"."avatar_upload_id" IS NULL AND "conversations"."created_by_account_id" IS NULL AND "conversations"."client_group_id" IS NULL AND "conversations"."original_create_hash" IS NULL) OR ("conversations"."kind"='group' AND "conversations"."title" IS NOT NULL AND char_length(btrim("conversations"."title")) BETWEEN 1 AND 100 AND "conversations"."owner_account_id" IS NOT NULL AND "conversations"."created_by_account_id" IS NOT NULL AND "conversations"."client_group_id" IS NOT NULL AND "conversations"."original_create_hash" IS NOT NULL))
);
--> statement-breakpoint
INSERT INTO "conversations" ("id","kind","created_at") SELECT "id",'direct',"created_at" FROM "direct_conversations";
--> statement-breakpoint
INSERT INTO "conversation_members" ("conversation_id","account_id","joined_at") SELECT "id","first_account_id","created_at" FROM "direct_conversations" UNION ALL SELECT "id","second_account_id","created_at" FROM "direct_conversations";
--> statement-breakpoint
ALTER TABLE "conversation_message_pins" DROP CONSTRAINT "conversation_message_pins_conversation_id_direct_conversations_id_fk";
--> statement-breakpoint
ALTER TABLE "conversation_preferences" DROP CONSTRAINT "conversation_preferences_conversation_id_direct_conversations_id_fk";
--> statement-breakpoint
ALTER TABLE "message_uploads" DROP CONSTRAINT "message_uploads_conversation_id_direct_conversations_id_fk";
--> statement-breakpoint
ALTER TABLE "messages" DROP CONSTRAINT "messages_conversation_id_direct_conversations_id_fk";
--> statement-breakpoint
ALTER TABLE "conversation_members" ADD CONSTRAINT "conversation_members_conversation_id_conversations_id_fk" FOREIGN KEY ("conversation_id") REFERENCES "public"."conversations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "conversation_members" ADD CONSTRAINT "conversation_members_account_id_accounts_id_fk" FOREIGN KEY ("account_id") REFERENCES "public"."accounts"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "conversations" ADD CONSTRAINT "conversations_owner_account_id_accounts_id_fk" FOREIGN KEY ("owner_account_id") REFERENCES "public"."accounts"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "conversations" ADD CONSTRAINT "conversations_avatar_upload_id_message_uploads_id_fk" FOREIGN KEY ("avatar_upload_id") REFERENCES "public"."message_uploads"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "conversations" ADD CONSTRAINT "conversations_created_by_account_id_accounts_id_fk" FOREIGN KEY ("created_by_account_id") REFERENCES "public"."accounts"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "conversation_members_account_active_idx" ON "conversation_members" USING btree ("account_id","conversation_id") WHERE "conversation_members"."left_at" IS NULL;--> statement-breakpoint
CREATE UNIQUE INDEX "conversations_creator_attempt_unique" ON "conversations" USING btree ("created_by_account_id","client_group_id");--> statement-breakpoint
ALTER TABLE "conversation_message_pins" ADD CONSTRAINT "conversation_message_pins_conversation_id_conversations_id_fk" FOREIGN KEY ("conversation_id") REFERENCES "public"."conversations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "conversation_preferences" ADD CONSTRAINT "conversation_preferences_conversation_id_conversations_id_fk" FOREIGN KEY ("conversation_id") REFERENCES "public"."conversations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "direct_conversations" ADD CONSTRAINT "direct_conversations_id_conversations_id_fk" FOREIGN KEY ("id") REFERENCES "public"."conversations"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "message_uploads" ADD CONSTRAINT "message_uploads_conversation_id_conversations_id_fk" FOREIGN KEY ("conversation_id") REFERENCES "public"."conversations"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "messages" ADD CONSTRAINT "messages_conversation_id_conversations_id_fk" FOREIGN KEY ("conversation_id") REFERENCES "public"."conversations"("id") ON DELETE restrict ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "conversations" ADD CONSTRAINT "conversations_owner_membership_fk" FOREIGN KEY ("id","owner_account_id") REFERENCES "conversation_members" ("conversation_id","account_id") DEFERRABLE INITIALLY DEFERRED;
