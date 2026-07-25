CREATE TABLE public.video_sessions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id text NOT NULL,
  day integer NOT NULL,
  video_url text NOT NULL,
  is_playing boolean NOT NULL DEFAULT false,
  anchor_position numeric NOT NULL DEFAULT 0,
  anchor_time timestamptz NOT NULL DEFAULT now(),
  ended boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (workspace_id, day)
);
CREATE INDEX video_sessions_ws_day_idx ON public.video_sessions (workspace_id, day);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.video_sessions TO anon, authenticated;
GRANT ALL ON public.video_sessions TO service_role;
ALTER TABLE public.video_sessions ENABLE ROW LEVEL SECURITY;
CREATE POLICY "open video_sessions" ON public.video_sessions FOR ALL USING (true) WITH CHECK (true);
CREATE TRIGGER video_sessions_touch_updated_at
  BEFORE UPDATE ON public.video_sessions
  FOR EACH ROW EXECUTE FUNCTION public.attendance_touch_updated_at();
ALTER PUBLICATION supabase_realtime ADD TABLE public.video_sessions;