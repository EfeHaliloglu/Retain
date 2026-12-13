CREATE TABLE `upload_tasks` (
	`id` text PRIMARY KEY NOT NULL,
	`session_id` text NOT NULL,
	`kind` text NOT NULL,
	`seq` integer DEFAULT 0 NOT NULL,
	`state` text DEFAULT 'pending' NOT NULL,
	`attempts` integer DEFAULT 0 NOT NULL,
	`next_at` integer,
	`last_error` text,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`session_id`) REFERENCES `sessions`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `upload_tasks_session_idx` ON `upload_tasks` (`session_id`);--> statement-breakpoint
CREATE INDEX `upload_tasks_state_idx` ON `upload_tasks` (`state`);--> statement-breakpoint
ALTER TABLE `recordings` ADD `mime_type` text DEFAULT 'audio/aac' NOT NULL;