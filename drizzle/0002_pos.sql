CREATE TABLE "costume_categories" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" varchar(120) NOT NULL,
	"code" varchar(8) NOT NULL,
	"description" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "costume_categories_code_unique" UNIQUE("code")
);
--> statement-breakpoint
CREATE TABLE "costume_items" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"code" varchar(40) NOT NULL,
	"part_id" uuid NOT NULL,
	"branch_id" uuid,
	"batch_id" uuid,
	"cost_cents" bigint DEFAULT 0 NOT NULL,
	"status" varchar(10) DEFAULT 'in_stock' NOT NULL,
	"note" varchar(200),
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "costume_items_code_unique" UNIQUE("code")
);
--> statement-breakpoint
CREATE TABLE "costume_parts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"set_id" uuid,
	"name" varchar(120) NOT NULL,
	"code" varchar(10) NOT NULL,
	"kind" varchar(10) DEFAULT 'costume' NOT NULL,
	"qty_per_set" integer DEFAULT 1 NOT NULL,
	"value_cents" bigint DEFAULT 0 NOT NULL,
	"rent_per_day_cents" bigint DEFAULT 0 NOT NULL,
	"photo_id" uuid,
	"last_no" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "costume_sets" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"category_id" uuid NOT NULL,
	"name" varchar(120) NOT NULL,
	"code" varchar(8) NOT NULL,
	"description" text,
	"photo_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "customers" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"nic" varchar(12) NOT NULL,
	"name" varchar(120) NOT NULL,
	"phone" varchar(10),
	"fb_follower" boolean DEFAULT false NOT NULL,
	"notes" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "customers_nic_unique" UNIQUE("nic")
);
--> statement-breakpoint
CREATE TABLE "item_movements" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"item_id" uuid NOT NULL,
	"type" varchar(12) NOT NULL,
	"rental_id" uuid,
	"batch_id" uuid,
	"note" varchar(200),
	"user_id" uuid,
	"at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "loyalty_discounts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" varchar(80) NOT NULL,
	"cond" varchar(6) NOT NULL,
	"param" varchar(40),
	"kind" varchar(5) NOT NULL,
	"value" integer NOT NULL,
	"once" boolean DEFAULT false NOT NULL,
	"active" boolean DEFAULT true NOT NULL,
	"sort" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "loyalty_rules" (
	"type" varchar(10) PRIMARY KEY NOT NULL,
	"points" integer NOT NULL,
	"active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "loyalty_tiers" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" varchar(40) NOT NULL,
	"min_points" integer NOT NULL,
	"benefit" varchar(160),
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "media" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"mime" varchar(40) NOT NULL,
	"bytes" "bytea" NOT NULL,
	"width" integer,
	"height" integer,
	"created_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "rental_items" (
	"rental_id" uuid NOT NULL,
	"item_id" uuid NOT NULL,
	"returned_at" timestamp with time zone,
	"returned_by" uuid,
	"damage_cents" bigint DEFAULT 0 NOT NULL,
	"damage_note" varchar(200),
	"missing" boolean DEFAULT false NOT NULL,
	CONSTRAINT "rental_items_rental_id_item_id_pk" PRIMARY KEY("rental_id","item_id")
);
--> statement-breakpoint
CREATE TABLE "rentals" (
	"id" uuid PRIMARY KEY NOT NULL,
	"bill_code" varchar(16) NOT NULL,
	"customer_id" uuid NOT NULL,
	"branch_id" uuid,
	"event" varchar(120),
	"out_date" date NOT NULL,
	"days" integer NOT NULL,
	"due_date" date NOT NULL,
	"rent_cents" bigint NOT NULL,
	"discount_cents" bigint DEFAULT 0 NOT NULL,
	"net_rent_cents" bigint NOT NULL,
	"deposit_cents" bigint DEFAULT 0 NOT NULL,
	"discounts" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"method" varchar(10) DEFAULT 'cash' NOT NULL,
	"status" varchar(10) DEFAULT 'open' NOT NULL,
	"settlement" jsonb,
	"settled_at" timestamp with time zone,
	"sync_issue" text,
	"created_by" uuid,
	"issued_at" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "rentals_bill_code_unique" UNIQUE("bill_code")
);
--> statement-breakpoint
CREATE TABLE "stock_batches" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"ref" varchar(60),
	"supplier" varchar(120),
	"note" text,
	"branch_id" uuid,
	"photo_id" uuid,
	"total_cents" bigint DEFAULT 0 NOT NULL,
	"created_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "sync_ops" (
	"id" uuid PRIMARY KEY NOT NULL,
	"device_id" varchar(40) NOT NULL,
	"user_id" uuid,
	"type" varchar(24) NOT NULL,
	"payload" jsonb NOT NULL,
	"status" varchar(10) NOT NULL,
	"message" text,
	"made_at" timestamp with time zone NOT NULL,
	"received_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "costume_items" ADD CONSTRAINT "costume_items_part_id_costume_parts_id_fk" FOREIGN KEY ("part_id") REFERENCES "public"."costume_parts"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "costume_items" ADD CONSTRAINT "costume_items_branch_id_branches_id_fk" FOREIGN KEY ("branch_id") REFERENCES "public"."branches"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "costume_items" ADD CONSTRAINT "costume_items_batch_id_stock_batches_id_fk" FOREIGN KEY ("batch_id") REFERENCES "public"."stock_batches"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "costume_parts" ADD CONSTRAINT "costume_parts_set_id_costume_sets_id_fk" FOREIGN KEY ("set_id") REFERENCES "public"."costume_sets"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "costume_parts" ADD CONSTRAINT "costume_parts_photo_id_media_id_fk" FOREIGN KEY ("photo_id") REFERENCES "public"."media"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "costume_sets" ADD CONSTRAINT "costume_sets_category_id_costume_categories_id_fk" FOREIGN KEY ("category_id") REFERENCES "public"."costume_categories"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "costume_sets" ADD CONSTRAINT "costume_sets_photo_id_media_id_fk" FOREIGN KEY ("photo_id") REFERENCES "public"."media"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "item_movements" ADD CONSTRAINT "item_movements_item_id_costume_items_id_fk" FOREIGN KEY ("item_id") REFERENCES "public"."costume_items"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "item_movements" ADD CONSTRAINT "item_movements_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "media" ADD CONSTRAINT "media_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "rental_items" ADD CONSTRAINT "rental_items_rental_id_rentals_id_fk" FOREIGN KEY ("rental_id") REFERENCES "public"."rentals"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "rental_items" ADD CONSTRAINT "rental_items_item_id_costume_items_id_fk" FOREIGN KEY ("item_id") REFERENCES "public"."costume_items"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "rental_items" ADD CONSTRAINT "rental_items_returned_by_users_id_fk" FOREIGN KEY ("returned_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "rentals" ADD CONSTRAINT "rentals_customer_id_customers_id_fk" FOREIGN KEY ("customer_id") REFERENCES "public"."customers"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "rentals" ADD CONSTRAINT "rentals_branch_id_branches_id_fk" FOREIGN KEY ("branch_id") REFERENCES "public"."branches"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "rentals" ADD CONSTRAINT "rentals_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "stock_batches" ADD CONSTRAINT "stock_batches_branch_id_branches_id_fk" FOREIGN KEY ("branch_id") REFERENCES "public"."branches"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "stock_batches" ADD CONSTRAINT "stock_batches_photo_id_media_id_fk" FOREIGN KEY ("photo_id") REFERENCES "public"."media"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "stock_batches" ADD CONSTRAINT "stock_batches_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sync_ops" ADD CONSTRAINT "sync_ops_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "items_part_idx" ON "costume_items" USING btree ("part_id");--> statement-breakpoint
CREATE INDEX "items_status_idx" ON "costume_items" USING btree ("status");--> statement-breakpoint
CREATE INDEX "items_updated_idx" ON "costume_items" USING btree ("updated_at");--> statement-breakpoint
CREATE UNIQUE INDEX "parts_set_code_uq" ON "costume_parts" USING btree ("set_id","code");--> statement-breakpoint
CREATE UNIQUE INDEX "sets_cat_code_uq" ON "costume_sets" USING btree ("category_id","code");--> statement-breakpoint
CREATE INDEX "customers_updated_idx" ON "customers" USING btree ("updated_at");--> statement-breakpoint
CREATE INDEX "moves_item_idx" ON "item_movements" USING btree ("item_id","at");--> statement-breakpoint
CREATE INDEX "rental_items_item_idx" ON "rental_items" USING btree ("item_id");--> statement-breakpoint
CREATE INDEX "rentals_customer_idx" ON "rentals" USING btree ("customer_id");--> statement-breakpoint
CREATE INDEX "rentals_status_idx" ON "rentals" USING btree ("status");--> statement-breakpoint
CREATE INDEX "rentals_updated_idx" ON "rentals" USING btree ("updated_at");--> statement-breakpoint
CREATE INDEX "sync_ops_received_idx" ON "sync_ops" USING btree ("received_at");