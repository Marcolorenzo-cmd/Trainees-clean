
-- chat_reads: change PK to include workspace_id so upsert onConflict matches
ALTER TABLE public.chat_reads DROP CONSTRAINT IF EXISTS chat_reads_pkey;
ALTER TABLE public.chat_reads ALTER COLUMN workspace_id SET NOT NULL;
ALTER TABLE public.chat_reads ADD CONSTRAINT chat_reads_pkey PRIMARY KEY (workspace_id, message_id, trainee_id);

-- chat_mutes: same
ALTER TABLE public.chat_mutes DROP CONSTRAINT IF EXISTS chat_mutes_pkey;
ALTER TABLE public.chat_mutes ALTER COLUMN workspace_id SET NOT NULL;
ALTER TABLE public.chat_mutes ADD CONSTRAINT chat_mutes_pkey PRIMARY KEY (workspace_id, trainee_id);
