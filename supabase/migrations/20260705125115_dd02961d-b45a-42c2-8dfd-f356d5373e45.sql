
ALTER TABLE public.attendance_logs
  ADD COLUMN IF NOT EXISTS event_type text,
  ADD COLUMN IF NOT EXISTS actor_type text,
  ADD COLUMN IF NOT EXISTS actor_id uuid,
  ADD COLUMN IF NOT EXISTS actor_name text,
  ADD COLUMN IF NOT EXISTS details jsonb;

CREATE INDEX IF NOT EXISTS attendance_logs_event_idx
  ON public.attendance_logs (workspace_id, event_type, attempted_at DESC);
