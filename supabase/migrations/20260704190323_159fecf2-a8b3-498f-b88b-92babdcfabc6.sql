ALTER TABLE public.attendance
  ADD COLUMN IF NOT EXISTS login_screenshot_attempts jsonb NOT NULL DEFAULT '[]'::jsonb;