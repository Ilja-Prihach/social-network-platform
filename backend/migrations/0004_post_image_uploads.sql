CREATE TABLE "post_image_uploads" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"account_id" uuid NOT NULL,
	"mime_type" text NOT NULL,
	"file_size" integer NOT NULL,
	"width" integer NOT NULL,
	"height" integer NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"expires_at" timestamp with time zone DEFAULT now() + interval '30 days' NOT NULL,
	CONSTRAINT "post_image_uploads_mime_type" CHECK ("post_image_uploads"."mime_type" IN ('image/jpeg', 'image/png', 'image/webp')),
	CONSTRAINT "post_image_uploads_file_size_positive" CHECK ("post_image_uploads"."file_size" > 0),
	CONSTRAINT "post_image_uploads_dimensions_positive" CHECK ("post_image_uploads"."width" > 0 AND "post_image_uploads"."height" > 0),
	CONSTRAINT "post_image_uploads_expiry" CHECK ("post_image_uploads"."expires_at" > "post_image_uploads"."created_at")
);
--> statement-breakpoint
ALTER TABLE "post_image_uploads" ADD CONSTRAINT "post_image_uploads_account_id_accounts_id_fk" FOREIGN KEY ("account_id") REFERENCES "public"."accounts"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "post_image_uploads_expiry_idx" ON "post_image_uploads" USING btree ("expires_at");