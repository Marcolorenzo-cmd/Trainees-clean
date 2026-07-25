
CREATE TABLE public.batch_archives (
  id uuid NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  workspace_id uuid NOT NULL,
  name text NOT NULL,
  seq integer NOT NULL DEFAULT 0,
  trainee_count integer NOT NULL DEFAULT 0,
  submission_count integer NOT NULL DEFAULT 0,
  snapshot jsonb NOT NULL DEFAULT '{}'::jsonb,
  archived_at timestamptz NOT NULL DEFAULT now(),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX batch_archives_ws_idx ON public.batch_archives (workspace_id, archived_at DESC);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.batch_archives TO anon, authenticated;
GRANT ALL ON public.batch_archives TO service_role;

ALTER TABLE public.batch_archives ENABLE ROW LEVEL SECURITY;

CREATE POLICY "open_batch_archives" ON public.batch_archives
  FOR ALL USING (true) WITH CHECK (true);
