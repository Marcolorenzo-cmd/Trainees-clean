
ALTER TABLE public.task_submissions DROP CONSTRAINT IF EXISTS task_submissions_trainee_id_day_number_task_index_key;
ALTER TABLE public.task_submissions ADD CONSTRAINT task_submissions_ws_trainee_day_task_key UNIQUE (workspace_id, trainee_id, day_number, task_index);

ALTER TABLE public.admin_evaluations DROP CONSTRAINT IF EXISTS admin_evaluations_trainee_id_day_number_key;
ALTER TABLE public.admin_evaluations ADD CONSTRAINT admin_evaluations_ws_trainee_day_key UNIQUE (workspace_id, trainee_id, day_number);
