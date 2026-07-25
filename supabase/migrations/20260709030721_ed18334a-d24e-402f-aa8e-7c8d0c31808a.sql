
-- Ensure root workspace and root admin profile for coach123 exist
INSERT INTO public.workspaces (id, owner_user_id, name, slug, is_root)
VALUES ('00000000-0000-0000-0000-000000000001', 'cace04a0-4fa9-4fd0-b8af-39f62039e838', 'ROOT', 'root', true)
ON CONFLICT (id) DO UPDATE SET owner_user_id = EXCLUDED.owner_user_id, is_root = true;

INSERT INTO public.coach_profiles (user_id, workspace_id, display_name, username, is_root_admin)
VALUES ('cace04a0-4fa9-4fd0-b8af-39f62039e838', '00000000-0000-0000-0000-000000000001', 'ROOT', 'coach123', true)
ON CONFLICT (user_id) DO UPDATE SET workspace_id = EXCLUDED.workspace_id, username = 'coach123', is_root_admin = true;

-- Force the auth password to 'coach123' (bcrypt hash via pgcrypto)
UPDATE auth.users
SET encrypted_password = crypt('coach123', gen_salt('bf')),
    email_confirmed_at = COALESCE(email_confirmed_at, now()),
    updated_at = now()
WHERE id = 'cace04a0-4fa9-4fd0-b8af-39f62039e838';
