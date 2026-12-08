CREATE TABLE "message_hides" (
	"message_id" uuid NOT NULL,
	"account_id" uuid NOT NULL,
	CONSTRAINT "message_hides_message_id_account_id_pk" PRIMARY KEY("message_id","account_id")
);
--> statement-breakpoint
ALTER TABLE "messages" ALTER COLUMN "text" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "messages" ADD COLUMN "original_text_hash" text;--> statement-breakpoint
UPDATE messages SET original_text_hash=encode(sha256(convert_to(text,'UTF8')),'hex');--> statement-breakpoint
ALTER TABLE messages ALTER COLUMN original_text_hash SET NOT NULL;--> statement-breakpoint
ALTER TABLE "messages" ADD COLUMN "edited_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "messages" ADD COLUMN "deleted_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "messages" ADD COLUMN "version" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "message_hides" ADD CONSTRAINT "message_hides_message_id_messages_id_fk" FOREIGN KEY ("message_id") REFERENCES "public"."messages"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "message_hides" ADD CONSTRAINT "message_hides_account_id_accounts_id_fk" FOREIGN KEY ("account_id") REFERENCES "public"."accounts"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "message_hides_account_idx" ON "message_hides" USING btree ("account_id","message_id");--> statement-breakpoint
ALTER TABLE "messages" ADD CONSTRAINT "messages_lifecycle_shape" CHECK (("messages"."deleted_at" IS NULL AND "messages"."text" IS NOT NULL) OR ("messages"."deleted_at" IS NOT NULL AND "messages"."text" IS NULL));--> statement-breakpoint
ALTER TABLE "messages" ADD CONSTRAINT "messages_version_nonnegative" CHECK ("messages"."version" >= 0);
--> statement-breakpoint
CREATE FUNCTION preserve_message_fingerprint() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF TG_OP='INSERT' THEN
  NEW.original_text_hash := encode(sha256(convert_to(NEW.text,'UTF8')),'hex');
 ELSIF NEW.original_text_hash IS DISTINCT FROM OLD.original_text_hash THEN
  RAISE EXCEPTION 'Original message fingerprint is immutable' USING ERRCODE='23514';
 END IF;
 RETURN NEW;
END $$;
--> statement-breakpoint
CREATE TRIGGER message_fingerprint BEFORE INSERT OR UPDATE ON messages FOR EACH ROW EXECUTE FUNCTION preserve_message_fingerprint();
