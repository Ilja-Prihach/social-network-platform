CREATE TABLE "message_reactions" (
	"message_id" uuid NOT NULL,
	"account_id" uuid NOT NULL,
	"emoji" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "message_reactions_message_id_account_id_pk" PRIMARY KEY("message_id","account_id"),
	CONSTRAINT "message_reactions_emoji_length" CHECK (char_length("message_reactions"."emoji") BETWEEN 1 AND 64)
);
--> statement-breakpoint
ALTER TABLE "messages" ADD COLUMN "reply_to_id" uuid;--> statement-breakpoint
ALTER TABLE "messages" ADD COLUMN "forward_source_id" uuid;--> statement-breakpoint
ALTER TABLE "messages" ADD COLUMN "forward_author_profile_id" integer;--> statement-breakpoint
ALTER TABLE "messages" ADD COLUMN "forward_author_name" text;--> statement-breakpoint
ALTER TABLE "message_reactions" ADD CONSTRAINT "message_reactions_message_id_messages_id_fk" FOREIGN KEY ("message_id") REFERENCES "public"."messages"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "message_reactions" ADD CONSTRAINT "message_reactions_account_id_accounts_id_fk" FOREIGN KEY ("account_id") REFERENCES "public"."accounts"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "message_reactions_emoji_actor_idx" ON "message_reactions" USING btree ("message_id","emoji","account_id");--> statement-breakpoint
ALTER TABLE "messages" ADD CONSTRAINT "messages_reply_to_id_messages_id_fk" FOREIGN KEY ("reply_to_id") REFERENCES "public"."messages"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "messages" ADD CONSTRAINT "messages_forward_source_id_messages_id_fk" FOREIGN KEY ("forward_source_id") REFERENCES "public"."messages"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "messages" ADD CONSTRAINT "messages_forward_author_profile_id_profiles_public_id_fk" FOREIGN KEY ("forward_author_profile_id") REFERENCES "public"."profiles"("public_id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "messages" ADD CONSTRAINT "messages_forward_author_shape" CHECK (("messages"."forward_author_profile_id" IS NULL AND "messages"."forward_author_name" IS NULL) OR ("messages"."forward_author_profile_id" IS NOT NULL AND "messages"."forward_author_name" IS NOT NULL AND "messages"."forward_source_id" IS NOT NULL));
--> statement-breakpoint
CREATE FUNCTION preserve_message_context() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF TG_OP='UPDATE' AND (NEW.reply_to_id IS DISTINCT FROM OLD.reply_to_id OR NEW.forward_source_id IS DISTINCT FROM OLD.forward_source_id) THEN
  RAISE EXCEPTION 'Original message context is immutable' USING ERRCODE='23514';
 END IF;
 IF NEW.reply_to_id IS NOT NULL AND NOT EXISTS(SELECT 1 FROM messages q WHERE q.id=NEW.reply_to_id AND q.conversation_id=NEW.conversation_id) THEN
  RAISE EXCEPTION 'Reply must belong to the same conversation' USING ERRCODE='23514';
 END IF;
 RETURN NEW;
END $$;
--> statement-breakpoint
CREATE TRIGGER message_context BEFORE INSERT OR UPDATE ON messages FOR EACH ROW EXECUTE FUNCTION preserve_message_context();
