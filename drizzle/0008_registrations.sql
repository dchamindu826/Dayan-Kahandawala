CREATE TABLE "registrations" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"source" varchar(8) NOT NULL,
	"dedupe_key" varchar(64) NOT NULL,
	"raw" jsonb NOT NULL,
	"data" jsonb NOT NULL,
	"branch_id" uuid,
	"class_id" uuid,
	"status" varchar(10) DEFAULT 'new' NOT NULL,
	"student_id" uuid,
	"submitted_at" timestamp with time zone,
	"handled_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "registrations_dedupe_key_unique" UNIQUE("dedupe_key")
);
--> statement-breakpoint
ALTER TABLE "students" ADD COLUMN "full_name" varchar(200);--> statement-breakpoint
ALTER TABLE "students" ADD COLUMN "phone" varchar(10);--> statement-breakpoint
ALTER TABLE "students" ADD COLUMN "whatsapp" varchar(20);--> statement-breakpoint
ALTER TABLE "students" ADD COLUMN "email" varchar(160);--> statement-breakpoint
ALTER TABLE "students" ADD COLUMN "address" varchar(300);--> statement-breakpoint
ALTER TABLE "students" ADD COLUMN "birthday" varchar(60);--> statement-breakpoint
ALTER TABLE "students" ADD COLUMN "details" jsonb;--> statement-breakpoint
ALTER TABLE "students" ADD COLUMN "qr_sheet_no" integer;--> statement-breakpoint
ALTER TABLE "registrations" ADD CONSTRAINT "registrations_branch_id_branches_id_fk" FOREIGN KEY ("branch_id") REFERENCES "public"."branches"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "registrations" ADD CONSTRAINT "registrations_class_id_classes_id_fk" FOREIGN KEY ("class_id") REFERENCES "public"."classes"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "registrations" ADD CONSTRAINT "registrations_student_id_students_id_fk" FOREIGN KEY ("student_id") REFERENCES "public"."students"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "registrations" ADD CONSTRAINT "registrations_handled_by_users_id_fk" FOREIGN KEY ("handled_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "registrations_status_idx" ON "registrations" USING btree ("status","created_at");--> statement-breakpoint
CREATE INDEX "students_qr_sheet_idx" ON "students" USING btree ("qr_sheet_no");