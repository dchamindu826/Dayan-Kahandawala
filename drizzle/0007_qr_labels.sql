CREATE TABLE "qr_labels" (
	"code" varchar(40) PRIMARY KEY NOT NULL,
	"batch_no" integer NOT NULL,
	"item_id" uuid,
	"assigned_at" timestamp with time zone,
	"voided_at" timestamp with time zone,
	"created_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "qr_labels_item_id_unique" UNIQUE("item_id")
);
--> statement-breakpoint
ALTER TABLE "qr_labels" ADD CONSTRAINT "qr_labels_item_id_costume_items_id_fk" FOREIGN KEY ("item_id") REFERENCES "public"."costume_items"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "qr_labels" ADD CONSTRAINT "qr_labels_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "qr_labels_batch_idx" ON "qr_labels" USING btree ("batch_no");