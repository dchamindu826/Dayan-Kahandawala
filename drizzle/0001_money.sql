CREATE TABLE "expenses" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"entry_date" date NOT NULL,
	"branch_id" uuid,
	"category" varchar(60) NOT NULL,
	"description" varchar(200),
	"paid_to" varchar(120),
	"amount_cents" bigint NOT NULL,
	"method" varchar(10) DEFAULT 'cash' NOT NULL,
	"created_by" uuid,
	"voided_at" timestamp with time zone,
	"voided_by" uuid,
	"void_reason" varchar(200),
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "income_entries" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"entry_date" date NOT NULL,
	"branch_id" uuid,
	"source" varchar(16) NOT NULL,
	"description" varchar(200) NOT NULL,
	"amount_cents" bigint NOT NULL,
	"method" varchar(10) DEFAULT 'cash' NOT NULL,
	"ref_type" varchar(24),
	"ref_id" varchar(64),
	"created_by" uuid,
	"voided_at" timestamp with time zone,
	"voided_by" uuid,
	"void_reason" varchar(200),
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "expenses" ADD CONSTRAINT "expenses_branch_id_branches_id_fk" FOREIGN KEY ("branch_id") REFERENCES "public"."branches"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "expenses" ADD CONSTRAINT "expenses_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "expenses" ADD CONSTRAINT "expenses_voided_by_users_id_fk" FOREIGN KEY ("voided_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "income_entries" ADD CONSTRAINT "income_entries_branch_id_branches_id_fk" FOREIGN KEY ("branch_id") REFERENCES "public"."branches"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "income_entries" ADD CONSTRAINT "income_entries_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "income_entries" ADD CONSTRAINT "income_entries_voided_by_users_id_fk" FOREIGN KEY ("voided_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "expense_date_idx" ON "expenses" USING btree ("entry_date");--> statement-breakpoint
CREATE INDEX "expense_branch_date_idx" ON "expenses" USING btree ("branch_id","entry_date");--> statement-breakpoint
CREATE INDEX "income_date_idx" ON "income_entries" USING btree ("entry_date");--> statement-breakpoint
CREATE INDEX "income_branch_date_idx" ON "income_entries" USING btree ("branch_id","entry_date");--> statement-breakpoint
CREATE UNIQUE INDEX "income_ref_uq" ON "income_entries" USING btree ("ref_type","ref_id");