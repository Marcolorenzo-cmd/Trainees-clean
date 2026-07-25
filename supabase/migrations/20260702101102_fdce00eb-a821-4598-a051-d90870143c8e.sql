
ALTER TABLE public.attendance
  ADD COLUMN IF NOT EXISTS snapshot_full_name TEXT,
  ADD COLUMN IF NOT EXISTS snapshot_email TEXT,
  ADD COLUMN IF NOT EXISTS snapshot_country TEXT;

ALTER TABLE public.attendance_logs
  ADD COLUMN IF NOT EXISTS snapshot_full_name TEXT,
  ADD COLUMN IF NOT EXISTS snapshot_email TEXT,
  ADD COLUMN IF NOT EXISTS snapshot_country TEXT;

ALTER TABLE public.attendance_logs
  ALTER COLUMN trainee_id DROP NOT NULL;
