CREATE TABLE "email_log" (
	"id" bigserial PRIMARY KEY NOT NULL,
	"kind" text NOT NULL,
	"to" text NOT NULL,
	"subject" text NOT NULL,
	"html" text NOT NULL,
	"text" text NOT NULL,
	"provider" text NOT NULL,
	"provider_id" text,
	"status" text NOT NULL,
	"error" text,
	"listing_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "alert_log" ADD COLUMN "board_key" text;--> statement-breakpoint
ALTER TABLE "alert_log" ADD COLUMN "cause_payment_id" uuid;--> statement-breakpoint
ALTER TABLE "email_log" ADD CONSTRAINT "email_log_listing_id_listings_id_fk" FOREIGN KEY ("listing_id") REFERENCES "public"."listings"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "email_log_time" ON "email_log" USING btree ("created_at");--> statement-breakpoint
ALTER TABLE "alert_log" ADD CONSTRAINT "alert_log_cause_payment_id_payments_id_fk" FOREIGN KEY ("cause_payment_id") REFERENCES "public"."payments"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "alert_log_sub_board_time" ON "alert_log" USING btree ("subscription_id","board_key","sent_at");--> statement-breakpoint
CREATE UNIQUE INDEX "alert_subs_listing_channel_target" ON "alert_subscriptions" USING btree ("listing_id","channel","target");