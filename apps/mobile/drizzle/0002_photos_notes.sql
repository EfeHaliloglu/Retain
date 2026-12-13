CREATE TABLE `board_notes` (
	`id` text PRIMARY KEY NOT NULL,
	`session_id` text NOT NULL,
	`board_image_id` text NOT NULL,
	`content_md` text NOT NULL,
	`latex` text NOT NULL,
	`uncertain` integer DEFAULT false NOT NULL,
	`at_ms` integer,
	FOREIGN KEY (`session_id`) REFERENCES `sessions`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `board_notes_session_idx` ON `board_notes` (`session_id`);--> statement-breakpoint
PRAGMA foreign_keys=OFF;--> statement-breakpoint
CREATE TABLE `__new_board_photos` (
	`id` text PRIMARY KEY NOT NULL,
	`session_id` text NOT NULL,
	`uri` text NOT NULL,
	`at_ms` integer,
	`upload_state` text DEFAULT 'pending' NOT NULL,
	FOREIGN KEY (`session_id`) REFERENCES `sessions`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
INSERT INTO `__new_board_photos`("id", "session_id", "uri", "at_ms", "upload_state") SELECT "id", "session_id", "uri", "at_ms", "upload_state" FROM `board_photos`;--> statement-breakpoint
DROP TABLE `board_photos`;--> statement-breakpoint
ALTER TABLE `__new_board_photos` RENAME TO `board_photos`;--> statement-breakpoint
PRAGMA foreign_keys=ON;--> statement-breakpoint
CREATE INDEX `board_photos_session_idx` ON `board_photos` (`session_id`);--> statement-breakpoint
ALTER TABLE `sessions` ADD `study_outputs` integer DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE `sessions` ADD `package_seq` integer;--> statement-breakpoint
ALTER TABLE `upload_tasks` ADD `ref` text;