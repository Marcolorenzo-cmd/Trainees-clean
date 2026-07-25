
CREATE TABLE public.attendance_logs (
  id UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  workspace_id UUID NOT NULL,
  trainee_id UUID NOT NULL,
  date DATE NOT NULL,
  day_number INTEGER,
  status TEXT NOT NULL,
  attempted_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  meeting_link_used TEXT,
  reason TEXT
);
CREATE INDEX attendance_logs_ws_date_idx ON public.attendance_logs(workspace_id, date DESC, attempted_at DESC);
CREATE INDEX attendance_logs_trainee_idx ON public.attendance_logs(workspace_id, trainee_id, date);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.attendance_logs TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.attendance_logs TO anon;
GRANT ALL ON public.attendance_logs TO service_role;
ALTER TABLE public.attendance_logs ENABLE ROW LEVEL SECURITY;
CREATE POLICY "attendance_logs_open" ON public.attendance_logs FOR ALL USING (true) WITH CHECK (true);
ALTER PUBLICATION supabase_realtime ADD TABLE public.attendance_logs;
