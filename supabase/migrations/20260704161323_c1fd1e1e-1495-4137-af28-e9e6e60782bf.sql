ALTER TABLE public.attendance
  ADD COLUMN IF NOT EXISTS login_screenshot_pending_approval boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS login_screenshot_approval text,
  ADD COLUMN IF NOT EXISTS login_screenshot_detected_email text;