
CREATE TABLE public.trainees (
  id UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  full_name TEXT NOT NULL,
  claiming_email TEXT NOT NULL,
  source_id TEXT NOT NULL,
  tu1_email TEXT,
  tu1_password TEXT,
  tu2_email TEXT,
  tu2_password TEXT,
  country TEXT,
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.trainees TO anon, authenticated;
GRANT ALL ON public.trainees TO service_role;
ALTER TABLE public.trainees ENABLE ROW LEVEL SECURITY;
CREATE POLICY "open trainees" ON public.trainees FOR ALL USING (true) WITH CHECK (true);

CREATE TABLE public.training_schedule (
  id UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  start_date DATE NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.training_schedule TO anon, authenticated;
GRANT ALL ON public.training_schedule TO service_role;
ALTER TABLE public.training_schedule ENABLE ROW LEVEL SECURITY;
CREATE POLICY "open schedule" ON public.training_schedule FOR ALL USING (true) WITH CHECK (true);

CREATE TABLE public.task_submissions (
  id UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  trainee_id UUID NOT NULL REFERENCES public.trainees(id) ON DELETE CASCADE,
  day_number INTEGER NOT NULL,
  task_index INTEGER NOT NULL,
  tu1_checked BOOLEAN NOT NULL DEFAULT false,
  tu2_checked BOOLEAN NOT NULL DEFAULT false,
  login_checked BOOLEAN NOT NULL DEFAULT false,
  logout_checked BOOLEAN NOT NULL DEFAULT false,
  done_checked BOOLEAN NOT NULL DEFAULT false,
  screenshot_urls TEXT[] NOT NULL DEFAULT '{}',
  submitted_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (trainee_id, day_number, task_index)
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.task_submissions TO anon, authenticated;
GRANT ALL ON public.task_submissions TO service_role;
ALTER TABLE public.task_submissions ENABLE ROW LEVEL SECURITY;
CREATE POLICY "open submissions" ON public.task_submissions FOR ALL USING (true) WITH CHECK (true);

CREATE TABLE public.admin_evaluations (
  id UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  trainee_id UUID NOT NULL REFERENCES public.trainees(id) ON DELETE CASCADE,
  day_number INTEGER NOT NULL,
  verified_tasks JSONB NOT NULL DEFAULT '{}'::jsonb,
  corrections JSONB NOT NULL DEFAULT '[]'::jsonb,
  mistake_images JSONB NOT NULL DEFAULT '{}'::jsonb,
  checked_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (trainee_id, day_number)
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.admin_evaluations TO anon, authenticated;
GRANT ALL ON public.admin_evaluations TO service_role;
ALTER TABLE public.admin_evaluations ENABLE ROW LEVEL SECURITY;
CREATE POLICY "open evaluations" ON public.admin_evaluations FOR ALL USING (true) WITH CHECK (true);
