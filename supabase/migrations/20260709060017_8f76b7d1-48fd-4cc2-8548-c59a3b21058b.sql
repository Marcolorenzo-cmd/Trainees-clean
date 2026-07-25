INSERT INTO public.coach_profiles (user_id, workspace_id, display_name, username, is_root_admin)
VALUES ('cace04a0-4fa9-4fd0-b8af-39f62039e838', '00000000-0000-0000-0000-000000000001', 'ROOT', 'coach123', true)
ON CONFLICT (user_id) DO UPDATE SET
  workspace_id = EXCLUDED.workspace_id,
  username = EXCLUDED.username,
  is_root_admin = true;