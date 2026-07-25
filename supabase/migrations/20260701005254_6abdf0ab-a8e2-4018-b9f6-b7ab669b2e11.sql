
-- 1. New tables
CREATE TABLE public.workspaces (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_user_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  name text NOT NULL,
  slug text NOT NULL UNIQUE,
  is_root boolean NOT NULL DEFAULT false,
  disabled boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.workspaces TO authenticated;
GRANT SELECT ON public.workspaces TO anon;
GRANT ALL ON public.workspaces TO service_role;
ALTER TABLE public.workspaces ENABLE ROW LEVEL SECURITY;
CREATE POLICY "open workspaces" ON public.workspaces FOR ALL USING (true) WITH CHECK (true);

CREATE TABLE public.invite_codes (
  code text PRIMARY KEY,
  created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  used_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  used_at timestamptz,
  expires_at timestamptz NOT NULL DEFAULT (now() + interval '7 days'),
  created_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.invite_codes TO authenticated;
GRANT SELECT, UPDATE ON public.invite_codes TO anon;
GRANT ALL ON public.invite_codes TO service_role;
ALTER TABLE public.invite_codes ENABLE ROW LEVEL SECURITY;
CREATE POLICY "open invite_codes" ON public.invite_codes FOR ALL USING (true) WITH CHECK (true);

CREATE TABLE public.coach_profiles (
  user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  workspace_id uuid NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
  display_name text NOT NULL,
  is_root_admin boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.coach_profiles TO authenticated;
GRANT SELECT ON public.coach_profiles TO anon;
GRANT ALL ON public.coach_profiles TO service_role;
ALTER TABLE public.coach_profiles ENABLE ROW LEVEL SECURITY;
CREATE POLICY "open coach_profiles" ON public.coach_profiles FOR ALL USING (true) WITH CHECK (true);

-- 2. Seed default (root) workspace
INSERT INTO public.workspaces (id, name, slug, is_root)
VALUES ('00000000-0000-0000-0000-000000000001', 'Root Workspace', 'root', true);

-- 3. Add workspace_id to existing tables (nullable), backfill, then NOT NULL
ALTER TABLE public.trainees          ADD COLUMN workspace_id uuid REFERENCES public.workspaces(id) ON DELETE CASCADE;
ALTER TABLE public.training_schedule ADD COLUMN workspace_id uuid REFERENCES public.workspaces(id) ON DELETE CASCADE;
ALTER TABLE public.admin_evaluations ADD COLUMN workspace_id uuid REFERENCES public.workspaces(id) ON DELETE CASCADE;
ALTER TABLE public.task_submissions  ADD COLUMN workspace_id uuid REFERENCES public.workspaces(id) ON DELETE CASCADE;
ALTER TABLE public.chat_messages     ADD COLUMN workspace_id uuid REFERENCES public.workspaces(id) ON DELETE CASCADE;
ALTER TABLE public.chat_reads        ADD COLUMN workspace_id uuid REFERENCES public.workspaces(id) ON DELETE CASCADE;
ALTER TABLE public.chat_mutes        ADD COLUMN workspace_id uuid REFERENCES public.workspaces(id) ON DELETE CASCADE;

UPDATE public.trainees          SET workspace_id = '00000000-0000-0000-0000-000000000001' WHERE workspace_id IS NULL;
UPDATE public.training_schedule SET workspace_id = '00000000-0000-0000-0000-000000000001' WHERE workspace_id IS NULL;
UPDATE public.admin_evaluations SET workspace_id = '00000000-0000-0000-0000-000000000001' WHERE workspace_id IS NULL;
UPDATE public.task_submissions  SET workspace_id = '00000000-0000-0000-0000-000000000001' WHERE workspace_id IS NULL;
UPDATE public.chat_messages     SET workspace_id = '00000000-0000-0000-0000-000000000001' WHERE workspace_id IS NULL;
UPDATE public.chat_reads        SET workspace_id = '00000000-0000-0000-0000-000000000001' WHERE workspace_id IS NULL;
UPDATE public.chat_mutes        SET workspace_id = '00000000-0000-0000-0000-000000000001' WHERE workspace_id IS NULL;

ALTER TABLE public.trainees          ALTER COLUMN workspace_id SET NOT NULL, ALTER COLUMN workspace_id SET DEFAULT '00000000-0000-0000-0000-000000000001';
ALTER TABLE public.training_schedule ALTER COLUMN workspace_id SET NOT NULL, ALTER COLUMN workspace_id SET DEFAULT '00000000-0000-0000-0000-000000000001';
ALTER TABLE public.admin_evaluations ALTER COLUMN workspace_id SET NOT NULL, ALTER COLUMN workspace_id SET DEFAULT '00000000-0000-0000-0000-000000000001';
ALTER TABLE public.task_submissions  ALTER COLUMN workspace_id SET NOT NULL, ALTER COLUMN workspace_id SET DEFAULT '00000000-0000-0000-0000-000000000001';
ALTER TABLE public.chat_messages     ALTER COLUMN workspace_id SET NOT NULL, ALTER COLUMN workspace_id SET DEFAULT '00000000-0000-0000-0000-000000000001';
ALTER TABLE public.chat_reads        ALTER COLUMN workspace_id SET NOT NULL, ALTER COLUMN workspace_id SET DEFAULT '00000000-0000-0000-0000-000000000001';
ALTER TABLE public.chat_mutes        ALTER COLUMN workspace_id SET NOT NULL, ALTER COLUMN workspace_id SET DEFAULT '00000000-0000-0000-0000-000000000001';

CREATE INDEX ON public.trainees          (workspace_id);
CREATE INDEX ON public.training_schedule (workspace_id);
CREATE INDEX ON public.admin_evaluations (workspace_id);
CREATE INDEX ON public.task_submissions  (workspace_id);
CREATE INDEX ON public.chat_messages     (workspace_id);
CREATE INDEX ON public.chat_reads        (workspace_id);
CREATE INDEX ON public.chat_mutes        (workspace_id);

-- 4. app_settings: composite key (workspace_id, key)
ALTER TABLE public.app_settings ADD COLUMN workspace_id uuid REFERENCES public.workspaces(id) ON DELETE CASCADE;
UPDATE public.app_settings SET workspace_id = '00000000-0000-0000-0000-000000000001' WHERE workspace_id IS NULL;
ALTER TABLE public.app_settings ALTER COLUMN workspace_id SET NOT NULL, ALTER COLUMN workspace_id SET DEFAULT '00000000-0000-0000-0000-000000000001';
-- Rebuild PK to (workspace_id, key)
DO $$
DECLARE
  pk_name text;
BEGIN
  SELECT conname INTO pk_name FROM pg_constraint
  WHERE conrelid = 'public.app_settings'::regclass AND contype = 'p';
  IF pk_name IS NOT NULL THEN
    EXECUTE format('ALTER TABLE public.app_settings DROP CONSTRAINT %I', pk_name);
  END IF;
END $$;
ALTER TABLE public.app_settings ADD PRIMARY KEY (workspace_id, key);
