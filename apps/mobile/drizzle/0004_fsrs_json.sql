CREATE TABLE `card_state` (
	`card_id` text PRIMARY KEY NOT NULL,
	`due` integer NOT NULL,
	`state` integer NOT NULL,
	`reps` integer NOT NULL,
	`lapses` integer NOT NULL,
	`last_review` integer,
	`fsrs` text NOT NULL,
	`deleted_at` integer
);
--> statement-breakpoint
CREATE INDEX `card_state_due_idx` ON `card_state` (`due`);--> statement-breakpoint
CREATE TABLE `review_logs` (
	`id` text PRIMARY KEY NOT NULL,
	`card_id` text NOT NULL,
	`rating` integer NOT NULL,
	`state` integer NOT NULL,
	`reviewed_at` integer NOT NULL,
	`fsrs` text NOT NULL
);
--> statement-breakpoint
CREATE INDEX `review_logs_card_idx` ON `review_logs` (`card_id`,`reviewed_at`);--> statement-breakpoint
CREATE INDEX `review_logs_time_idx` ON `review_logs` (`reviewed_at`);