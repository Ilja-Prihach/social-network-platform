CREATE TABLE "message_receipts" (
	"message_id" uuid NOT NULL,
	"recipient_id" uuid NOT NULL,
	"delivered_at" timestamp with time zone,
	"read_at" timestamp with time zone,
	CONSTRAINT "message_receipts_message_id_recipient_id_pk" PRIMARY KEY("message_id","recipient_id"),
	CONSTRAINT "message_receipts_read_delivered" CHECK ("message_receipts"."read_at" IS NULL OR ("message_receipts"."delivered_at" IS NOT NULL AND "message_receipts"."read_at" >= "message_receipts"."delivered_at"))
);
--> statement-breakpoint
ALTER TABLE "notifications" DROP CONSTRAINT "notifications_kind";--> statement-breakpoint
ALTER TABLE "notifications" ADD COLUMN "message_id" uuid;--> statement-breakpoint
ALTER TABLE "message_receipts" ADD CONSTRAINT "message_receipts_message_id_messages_id_fk" FOREIGN KEY ("message_id") REFERENCES "public"."messages"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "message_receipts" ADD CONSTRAINT "message_receipts_recipient_id_accounts_id_fk" FOREIGN KEY ("recipient_id") REFERENCES "public"."accounts"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "message_receipts_pending_idx" ON "message_receipts" USING btree ("recipient_id","message_id") WHERE "message_receipts"."delivered_at" IS NULL;--> statement-breakpoint
CREATE INDEX "message_receipts_unread_idx" ON "message_receipts" USING btree ("recipient_id","message_id") WHERE "message_receipts"."read_at" IS NULL;--> statement-breakpoint
ALTER TABLE "notifications" ADD CONSTRAINT "notifications_message_id_messages_id_fk" FOREIGN KEY ("message_id") REFERENCES "public"."messages"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "notifications_message_recipient_unique" ON "notifications" USING btree ("message_id","recipient_id") WHERE "notifications"."kind" = 'message';--> statement-breakpoint
ALTER TABLE "notifications" ADD CONSTRAINT "notifications_message_shape" CHECK (("notifications"."kind" = 'message') = ("notifications"."message_id" IS NOT NULL) AND ("notifications"."kind" <> 'message' OR ("notifications"."post_id" IS NULL AND "notifications"."comment_id" IS NULL AND "notifications"."source_comment_id" IS NULL)));--> statement-breakpoint
ALTER TABLE "notifications" ADD CONSTRAINT "notifications_kind" CHECK ("notifications"."kind" IN ('post-like', 'follow', 'post-comment', 'comment-reply', 'comment-reaction', 'message'));--> statement-breakpoint
INSERT INTO message_receipts(message_id,recipient_id)
SELECT m.id,CASE WHEN m.author_id=c.first_account_id THEN c.second_account_id ELSE c.first_account_id END
FROM messages m JOIN direct_conversations c ON c.id=m.conversation_id
WHERE m.author_id IN (c.first_account_id,c.second_account_id);
--> statement-breakpoint
CREATE FUNCTION preserve_direct_pair() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF NEW.first_account_id IS DISTINCT FROM OLD.first_account_id OR NEW.second_account_id IS DISTINCT FROM OLD.second_account_id THEN
  RAISE EXCEPTION 'Direct conversation pair is immutable' USING ERRCODE='23514';
 END IF;
 RETURN NEW;
END $$;
--> statement-breakpoint
CREATE TRIGGER direct_pair_immutable BEFORE UPDATE ON direct_conversations FOR EACH ROW EXECUTE FUNCTION preserve_direct_pair();
