CREATE TABLE "bank_question_options" (
	"id" text PRIMARY KEY NOT NULL,
	"question_id" text NOT NULL,
	"position" integer NOT NULL,
	"text" text NOT NULL,
	"is_correct" boolean DEFAULT false NOT NULL
);
--> statement-breakpoint
CREATE TABLE "bank_question_roles" (
	"question_id" text NOT NULL,
	"job_role_id" text NOT NULL,
	CONSTRAINT "bank_question_roles_question_id_job_role_id_pk" PRIMARY KEY("question_id","job_role_id")
);
--> statement-breakpoint
CREATE TABLE "bank_question_skills" (
	"question_id" text NOT NULL,
	"skill" text NOT NULL,
	CONSTRAINT "bank_question_skills_question_id_skill_pk" PRIMARY KEY("question_id","skill")
);
--> statement-breakpoint
CREATE TABLE "bank_questions" (
	"id" text PRIMARY KEY NOT NULL,
	"external_key" text,
	"category_id" text NOT NULL,
	"subcategory_id" text NOT NULL,
	"text" text NOT NULL,
	"context" text DEFAULT '' NOT NULL,
	"kind" text DEFAULT 'concept' NOT NULL,
	"difficulty" integer NOT NULL,
	"marks" real DEFAULT 1 NOT NULL,
	"estimated_seconds" integer DEFAULT 60 NOT NULL,
	"explanation" text NOT NULL,
	"fingerprint" text NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL,
	"source" text DEFAULT 'seed' NOT NULL,
	"edited_by_admin" boolean DEFAULT false NOT NULL,
	"times_served" integer DEFAULT 0 NOT NULL,
	"times_correct" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "bank_questions_external_key_unique" UNIQUE("external_key")
);
--> statement-breakpoint
CREATE TABLE "question_categories" (
	"id" text PRIMARY KEY NOT NULL,
	"slug" text NOT NULL,
	"name" text NOT NULL,
	"description" text DEFAULT '' NOT NULL,
	"keywords" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"position" integer DEFAULT 0 NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "question_categories_slug_unique" UNIQUE("slug")
);
--> statement-breakpoint
CREATE TABLE "question_subcategories" (
	"id" text PRIMARY KEY NOT NULL,
	"category_id" text NOT NULL,
	"slug" text NOT NULL,
	"name" text NOT NULL,
	"keywords" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"position" integer DEFAULT 0 NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "question_subcategories_slug_unique" UNIQUE("slug")
);
--> statement-breakpoint
CREATE TABLE "user_topic_performance" (
	"id" text PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"category_slug" text NOT NULL,
	"subcategory_slug" text NOT NULL,
	"official_questions" integer DEFAULT 0 NOT NULL,
	"official_correct" integer DEFAULT 0 NOT NULL,
	"practice_questions" integer DEFAULT 0 NOT NULL,
	"practice_correct" integer DEFAULT 0 NOT NULL,
	"last_attempt_at" timestamp with time zone,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "assessment_attempts" ADD COLUMN "source" text DEFAULT 'ai' NOT NULL;--> statement-breakpoint
ALTER TABLE "assessment_attempts" ADD COLUMN "practice_scope" jsonb;--> statement-breakpoint
ALTER TABLE "assessment_stages" ADD COLUMN "question_source" text DEFAULT 'bank' NOT NULL;--> statement-breakpoint
ALTER TABLE "assessment_stages" ADD COLUMN "bank_kinds" jsonb DEFAULT '[]'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "generated_questions" ADD COLUMN "bank_question_id" text;--> statement-breakpoint
ALTER TABLE "generated_questions" ADD COLUMN "category_slug" text;--> statement-breakpoint
ALTER TABLE "generated_questions" ADD COLUMN "subcategory_slug" text;--> statement-breakpoint
ALTER TABLE "bank_question_options" ADD CONSTRAINT "bank_question_options_question_id_bank_questions_id_fk" FOREIGN KEY ("question_id") REFERENCES "public"."bank_questions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "bank_question_roles" ADD CONSTRAINT "bank_question_roles_question_id_bank_questions_id_fk" FOREIGN KEY ("question_id") REFERENCES "public"."bank_questions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "bank_question_roles" ADD CONSTRAINT "bank_question_roles_job_role_id_job_roles_id_fk" FOREIGN KEY ("job_role_id") REFERENCES "public"."job_roles"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "bank_question_skills" ADD CONSTRAINT "bank_question_skills_question_id_bank_questions_id_fk" FOREIGN KEY ("question_id") REFERENCES "public"."bank_questions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "bank_questions" ADD CONSTRAINT "bank_questions_category_id_question_categories_id_fk" FOREIGN KEY ("category_id") REFERENCES "public"."question_categories"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "bank_questions" ADD CONSTRAINT "bank_questions_subcategory_id_question_subcategories_id_fk" FOREIGN KEY ("subcategory_id") REFERENCES "public"."question_subcategories"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "question_subcategories" ADD CONSTRAINT "question_subcategories_category_id_question_categories_id_fk" FOREIGN KEY ("category_id") REFERENCES "public"."question_categories"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "user_topic_performance" ADD CONSTRAINT "user_topic_performance_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "bank_options_question_idx" ON "bank_question_options" USING btree ("question_id","position");--> statement-breakpoint
CREATE INDEX "bank_roles_role_idx" ON "bank_question_roles" USING btree ("job_role_id");--> statement-breakpoint
CREATE INDEX "bank_skills_skill_idx" ON "bank_question_skills" USING btree ("skill");--> statement-breakpoint
CREATE INDEX "bank_questions_pool_idx" ON "bank_questions" USING btree ("category_id","subcategory_id","difficulty","is_active");--> statement-breakpoint
CREATE INDEX "bank_questions_fingerprint_idx" ON "bank_questions" USING btree ("fingerprint");--> statement-breakpoint
CREATE INDEX "subcategories_category_idx" ON "question_subcategories" USING btree ("category_id");--> statement-breakpoint
CREATE UNIQUE INDEX "topic_performance_uq" ON "user_topic_performance" USING btree ("user_id","category_slug","subcategory_slug");--> statement-breakpoint
ALTER TABLE "generated_questions" ADD CONSTRAINT "generated_questions_bank_question_id_bank_questions_id_fk" FOREIGN KEY ("bank_question_id") REFERENCES "public"."bank_questions"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "attempts_one_open_per_stage" ON "assessment_attempts" USING btree ("assessment_id") WHERE "assessment_attempts"."status" in ('generating','ready','in_progress','grading') and "assessment_attempts"."assessment_id" is not null;--> statement-breakpoint
CREATE INDEX "questions_bank_history_idx" ON "generated_questions" USING btree ("user_id","bank_question_id");