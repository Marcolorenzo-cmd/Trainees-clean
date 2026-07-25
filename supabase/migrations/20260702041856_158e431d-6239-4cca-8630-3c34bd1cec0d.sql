
CREATE TABLE public.attendance (
  id UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  workspace_id UUID NOT NULL,
  trainee_id UUID NOT NULL,
  date DATE NOT NULL,
  day_number INTEGER,
  status TEXT NOT NULL CHECK (status IN ('present','late','absent')),
  checked_in_at TIMESTAMPTZ,
  reason TEXT,
  coach_override BOOLEAN NOT NULL DEFAULT false,
  meeting_link_used TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (workspace_id, trainee_id, date)
);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.attendance TO anon, authenticated;
GRANT ALL ON public.attendance TO service_role;

ALTER TABLE public.attendance ENABLE ROW LEVEL SECURITY;

CREATE POLICY "attendance_open" ON public.attendance
  FOR ALL USING (true) WITH CHECK (true);

CREATE OR REPLACE FUNCTION public.attendance_touch_updated_at()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SET search_path = public;

CREATE TRIGGER attendance_updated_at
  BEFORE UPDATE ON public.attendance
  FOR EACH ROW EXECUTE FUNCTION public.attendance_touch_updated_at();

ALTER PUBLICATION supabase_realtime ADD TABLE public.attendance;
