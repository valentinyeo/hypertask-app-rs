CREATE TABLE `daily_mrr_snapshots` (
	`date` text PRIMARY KEY NOT NULL,
	`rollup_id` text NOT NULL,
	`starting_mrr_cents` integer NOT NULL,
	`new_mrr_cents` integer NOT NULL,
	`expansion_mrr_cents` integer NOT NULL,
	`contraction_mrr_cents` integer NOT NULL,
	`churned_mrr_cents` integer NOT NULL,
	`ending_mrr_cents` integer NOT NULL,
	`paid_seats` integer NOT NULL,
	`paying_customers` integer NOT NULL,
	`trial_count` integer NOT NULL,
	`trial_conversion_rate` real,
	`nrr_ratio` real,
	CONSTRAINT "daily_mrr_snapshots_balance_check" CHECK("starting_mrr_cents" + "new_mrr_cents" + "expansion_mrr_cents" - "contraction_mrr_cents" - "churned_mrr_cents" = "ending_mrr_cents")
);
--> statement-breakpoint
CREATE TABLE `daily_customer_health` (
	`id` text PRIMARY KEY NOT NULL,
	`rollup_id` text NOT NULL,
	`date` text NOT NULL,
	`customer_id` text NOT NULL,
	`name` text NOT NULL,
	`email` text NOT NULL,
	`company_domain` text NOT NULL,
	`segment` text NOT NULL,
	`mrr_cents` integer NOT NULL,
	`ltv_cents` integer NOT NULL,
	`seats` integer NOT NULL,
	`active_tasks_30d` integer NOT NULL,
	`prior_tasks_30d` integer NOT NULL,
	`last_active_at` text,
	`days_since_active` real,
	`ai_cost_cents_30d` integer NOT NULL,
	`gross_margin_cents_30d` integer NOT NULL,
	`gross_margin_ratio` real,
	`health_flag` text NOT NULL,
	`stripe_url` text
);
--> statement-breakpoint
CREATE INDEX `daily_customer_health_date_idx` ON `daily_customer_health` (`date`,`customer_id`);
--> statement-breakpoint
CREATE INDEX `daily_customer_health_customer_idx` ON `daily_customer_health` (`customer_id`,`date`);
--> statement-breakpoint
CREATE TABLE `daily_growth_snapshots` (
	`id` text PRIMARY KEY NOT NULL,
	`rollup_id` text NOT NULL,
	`date` text NOT NULL,
	`window_days` integer NOT NULL,
	`payload_json` text NOT NULL
);
--> statement-breakpoint
CREATE INDEX `daily_growth_snapshots_window_date_idx` ON `daily_growth_snapshots` (`window_days`,`date`);
--> statement-breakpoint
CREATE TABLE `daily_product_health` (
	`id` text PRIMARY KEY NOT NULL,
	`rollup_id` text NOT NULL,
	`date` text NOT NULL,
	`payload_json` text NOT NULL
);
--> statement-breakpoint
CREATE INDEX `daily_product_health_date_idx` ON `daily_product_health` (`date`);
--> statement-breakpoint
CREATE TABLE `rollup_runs` (
	`rollup_id` text PRIMARY KEY NOT NULL,
	`date` text NOT NULL,
	`generated_at` text NOT NULL,
	`sources_json` text NOT NULL,
	`payload_json` text NOT NULL
);
--> statement-breakpoint
CREATE INDEX `rollup_runs_date_idx` ON `rollup_runs` (`date`,`rollup_id`);
