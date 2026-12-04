CREATE TABLE "cook_marks" (
	"day" date NOT NULL,
	"slug" text NOT NULL,
	"part" text NOT NULL,
	"idx" integer NOT NULL,
	"member_id" uuid NOT NULL,
	"at" timestamp with time zone NOT NULL,
	CONSTRAINT "cook_marks_day_slug_part_idx_pk" PRIMARY KEY("day","slug","part","idx")
);
--> statement-breakpoint
CREATE TABLE "waste_calendar" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"place_id" integer NOT NULL,
	"place_name" text NOT NULL,
	"street_id" integer NOT NULL,
	"street_name" text NOT NULL,
	"house_id" integer,
	"house_name" text,
	"fractions" jsonb NOT NULL,
	"skipped" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"for_whom" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"reminders" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"created_by" uuid NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	"fetched_at" timestamp with time zone,
	"fetch_error" text
);
--> statement-breakpoint
ALTER TABLE "events" ADD COLUMN "waste_id" uuid;--> statement-breakpoint
ALTER TABLE "cook_marks" ADD CONSTRAINT "cook_marks_member_id_members_id_fk" FOREIGN KEY ("member_id") REFERENCES "public"."members"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "waste_calendar" ADD CONSTRAINT "waste_calendar_created_by_members_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."members"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "events" ADD CONSTRAINT "events_waste_id_waste_calendar_id_fk" FOREIGN KEY ("waste_id") REFERENCES "public"."waste_calendar"("id") ON DELETE cascade ON UPDATE no action;