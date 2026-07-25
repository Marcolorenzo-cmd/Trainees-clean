CREATE TABLE public.video_comments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id text NOT NULL,
  day integer NOT NULL,
  author_name text NOT NULL,
  author_role text NOT NULL DEFAULT 'trainee',
  body text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX video_comments_ws_day_idx ON public.video_comments (workspace_id, day, created_at);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.video_comments TO anon, authenticated;
GRANT ALL ON public.video_comments TO service_role;
ALTER TABLE public.video_comments ENABLE ROW LEVEL SECURITY;
CREATE POLICY "open video_comments" ON public.video_comments FOR ALL USING (true) WITH CHECK (true);
ALTER PUBLICATION supabase_realtime ADD TABLE public.video_comments;