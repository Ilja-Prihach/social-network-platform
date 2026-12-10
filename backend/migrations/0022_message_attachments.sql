CREATE TABLE "message_attachments" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"message_id" uuid NOT NULL,
	"upload_id" uuid NOT NULL,
	"position" integer NOT NULL,
	CONSTRAINT "message_attachments_position" CHECK ("message_attachments"."position" BETWEEN 0 AND 9)
);
--> statement-breakpoint
CREATE TABLE "message_uploads" (
	"id" uuid PRIMARY KEY NOT NULL,
	"owner_id" uuid NOT NULL,
	"conversation_id" uuid NOT NULL,
	"filename" text NOT NULL,
	"expected_size" integer NOT NULL,
	"ready" boolean DEFAULT false NOT NULL,
	"kind" text,
	"mime_type" text,
	"file_size" integer,
	"width" integer,
	"height" integer,
	"claimed_at" timestamp with time zone,
	"expires_at" timestamp with time zone DEFAULT now()+interval '24 hours' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "message_uploads_expected_size" CHECK ("message_uploads"."expected_size" BETWEEN 1 AND 104857600),
	CONSTRAINT "message_uploads_filename" CHECK (char_length("message_uploads"."filename") BETWEEN 1 AND 200),
	CONSTRAINT "message_uploads_ready_shape" CHECK (NOT "message_uploads"."ready" OR ("message_uploads"."kind" IN ('image','video','file') AND "message_uploads"."mime_type" IS NOT NULL AND "message_uploads"."file_size" BETWEEN 1 AND CASE WHEN "message_uploads"."kind"='video' THEN 104857600 ELSE 20971520 END))
);
--> statement-breakpoint
ALTER TABLE "messages" DROP CONSTRAINT "messages_text_length";--> statement-breakpoint
ALTER TABLE "messages" DROP CONSTRAINT "messages_text_nonblank";--> statement-breakpoint
ALTER TABLE "messages" ADD COLUMN "original_attachments_hash" text DEFAULT 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855' NOT NULL;--> statement-breakpoint
ALTER TABLE "message_attachments" ADD CONSTRAINT "message_attachments_message_id_messages_id_fk" FOREIGN KEY ("message_id") REFERENCES "public"."messages"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "message_attachments" ADD CONSTRAINT "message_attachments_upload_id_message_uploads_id_fk" FOREIGN KEY ("upload_id") REFERENCES "public"."message_uploads"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "message_uploads" ADD CONSTRAINT "message_uploads_owner_id_accounts_id_fk" FOREIGN KEY ("owner_id") REFERENCES "public"."accounts"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "message_uploads" ADD CONSTRAINT "message_uploads_conversation_id_direct_conversations_id_fk" FOREIGN KEY ("conversation_id") REFERENCES "public"."direct_conversations"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "message_attachments_order_unique" ON "message_attachments" USING btree ("message_id","position");--> statement-breakpoint
CREATE UNIQUE INDEX "message_attachments_upload_unique" ON "message_attachments" USING btree ("message_id","upload_id");--> statement-breakpoint
CREATE INDEX "message_attachments_upload_idx" ON "message_attachments" USING btree ("upload_id");--> statement-breakpoint
CREATE INDEX "message_uploads_owner_expiry_idx" ON "message_uploads" USING btree ("owner_id","expires_at");--> statement-breakpoint
ALTER TABLE "messages" ADD CONSTRAINT "messages_text_length" CHECK (char_length("messages"."text") BETWEEN 0 AND 10000);--> statement-breakpoint
ALTER TABLE "messages" ADD CONSTRAINT "messages_text_nonblank" CHECK ("messages"."text" ~ '[^[:space:]]' OR "messages"."original_attachments_hash" <> 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855');--> statement-breakpoint
CREATE FUNCTION preserve_message_attachment_identity() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF NEW.original_attachments_hash IS DISTINCT FROM OLD.original_attachments_hash THEN
  RAISE EXCEPTION 'Original attachment identity is immutable' USING ERRCODE='23514';
 END IF;
 RETURN NEW;
END $$;
--> statement-breakpoint
CREATE TRIGGER messages_attachment_identity_immutable BEFORE UPDATE OF original_attachments_hash ON messages FOR EACH ROW EXECUTE FUNCTION preserve_message_attachment_identity();
--> statement-breakpoint
CREATE FUNCTION require_message_payload() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF EXISTS(SELECT 1 FROM messages m WHERE m.id=NEW.id AND m.deleted_at IS NULL AND m.text !~ '[^[:space:]]'
   AND NOT EXISTS(SELECT 1 FROM message_attachments a JOIN message_uploads u ON u.id=a.upload_id WHERE a.message_id=m.id AND u.ready)) THEN
  RAISE EXCEPTION 'A live message needs text or ready attachments' USING ERRCODE='23514';
 END IF;
 RETURN NULL;
END $$;
--> statement-breakpoint
CREATE CONSTRAINT TRIGGER messages_ready_payload AFTER INSERT OR UPDATE ON messages DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION require_message_payload();
