-- D72: the app says "events" instead of "bookings". Pages moved from /bookings to /events (old
-- addresses redirect, next.config.ts); update the words and links already stored in the database.
UPDATE "notifications" SET "link" = regexp_replace("link", '^/bookings(/|\?|$)', '/events\1') WHERE "link" LIKE '/bookings%';
UPDATE "roles" SET "description" = replace(replace("description", 'bookings', 'events'), 'booking', 'event') WHERE "description" LIKE '%booking%';
UPDATE "task_templates" SET "description" = replace("description", 'every new wedding booking', 'every new wedding') WHERE "description" LIKE '%booking%';
