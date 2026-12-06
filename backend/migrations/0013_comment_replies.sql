ALTER TABLE "notifications" DROP CONSTRAINT "notifications_kind";--> statement-breakpoint
ALTER TABLE "notifications" ADD COLUMN "comment_id" integer;--> statement-breakpoint
ALTER TABLE "post_comments" ADD COLUMN "root_id" integer;--> statement-breakpoint
ALTER TABLE "post_comments" ADD COLUMN "reply_to_id" integer;--> statement-breakpoint
ALTER TABLE "notifications" ADD CONSTRAINT "notifications_comment_id_post_comments_id_fk" FOREIGN KEY ("comment_id") REFERENCES "public"."post_comments"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "post_comments" ADD CONSTRAINT "post_comments_root_id_post_comments_id_fk" FOREIGN KEY ("root_id") REFERENCES "public"."post_comments"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "post_comments" ADD CONSTRAINT "post_comments_reply_to_id_post_comments_id_fk" FOREIGN KEY ("reply_to_id") REFERENCES "public"."post_comments"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "post_comments_root_created_idx" ON "post_comments" USING btree ("root_id","created_at","id");--> statement-breakpoint
ALTER TABLE "notifications" ADD CONSTRAINT "notifications_kind" CHECK ("notifications"."kind" IN ('post-like', 'follow', 'post-comment', 'comment-reply'));--> statement-breakpoint
ALTER TABLE "post_comments" ADD CONSTRAINT "post_comments_reply_links" CHECK (("post_comments"."root_id" IS NULL AND "post_comments"."reply_to_id" IS NULL) OR ("post_comments"."root_id" IS NOT NULL AND "post_comments"."reply_to_id" IS NOT NULL AND "post_comments"."root_id" <> "post_comments"."id" AND "post_comments"."reply_to_id" <> "post_comments"."id"));
--> statement-breakpoint
-- Both post_id and comment_id are cleared during post deletion. Check the latter
-- after both referential actions finish, regardless of PostgreSQL trigger order.
ALTER TABLE "notifications" ALTER CONSTRAINT "notifications_comment_id_post_comments_id_fk" DEFERRABLE INITIALLY DEFERRED;
