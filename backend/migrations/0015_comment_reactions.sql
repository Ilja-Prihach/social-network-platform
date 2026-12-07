CREATE TABLE "post_comment_reactions" (
	"comment_id" integer NOT NULL,
	"account_id" uuid NOT NULL,
	"emoji" text NOT NULL,
	CONSTRAINT "post_comment_reactions_comment_id_account_id_pk" PRIMARY KEY("comment_id","account_id"),
	CONSTRAINT "post_comment_reactions_emoji" CHECK ("post_comment_reactions"."emoji" IN ('👍', '❤️', '😂', '😮', '😢', '🔥'))
);
--> statement-breakpoint
ALTER TABLE "notifications" DROP CONSTRAINT "notifications_kind";--> statement-breakpoint
ALTER TABLE "post_comment_reactions" ADD CONSTRAINT "post_comment_reactions_comment_id_post_comments_id_fk" FOREIGN KEY ("comment_id") REFERENCES "public"."post_comments"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "post_comment_reactions" ADD CONSTRAINT "post_comment_reactions_account_id_accounts_id_fk" FOREIGN KEY ("account_id") REFERENCES "public"."accounts"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "notifications_actor_comment_reaction_unique" ON "notifications" USING btree ("actor_id","comment_id") WHERE "notifications"."kind" = 'comment-reaction';--> statement-breakpoint
ALTER TABLE "notifications" ADD CONSTRAINT "notifications_kind" CHECK ("notifications"."kind" IN ('post-like', 'follow', 'post-comment', 'comment-reply', 'comment-reaction'));