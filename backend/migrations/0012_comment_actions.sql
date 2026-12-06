ALTER TABLE "post_comments" DROP CONSTRAINT "post_comments_text_length";--> statement-breakpoint
ALTER TABLE "post_comments" ADD COLUMN "request_hash" text;--> statement-breakpoint
ALTER TABLE "post_comments" ADD COLUMN "deleted_at" timestamp with time zone;--> statement-breakpoint
UPDATE "post_comments" SET "request_hash" = encode(sha256(convert_to("text", 'UTF8')), 'hex');--> statement-breakpoint
ALTER TABLE "post_comments" ALTER COLUMN "request_hash" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "post_comments" ADD CONSTRAINT "post_comments_request_hash" CHECK ("post_comments"."request_hash" ~ '^[0-9a-f]{64}$');--> statement-breakpoint
ALTER TABLE "post_comments" ADD CONSTRAINT "post_comments_text_length" CHECK (("post_comments"."deleted_at" IS NULL AND char_length("post_comments"."text") BETWEEN 1 AND 2000 AND "post_comments"."text" ~ '[^[:space:]]') OR ("post_comments"."deleted_at" IS NOT NULL AND "post_comments"."text" = ''));