ALTER TABLE "notifications" ADD COLUMN "source_comment_id" integer;--> statement-breakpoint
ALTER TABLE "notifications" ADD CONSTRAINT "notifications_source_comment_id_post_comments_id_fk" FOREIGN KEY ("source_comment_id") REFERENCES "public"."post_comments"("id") ON DELETE set null ON UPDATE no action;
--> statement-breakpoint
-- Post deletion clears both references before this FK is checked.
ALTER TABLE "notifications" ALTER CONSTRAINT "notifications_source_comment_id_post_comments_id_fk" DEFERRABLE INITIALLY DEFERRED;
