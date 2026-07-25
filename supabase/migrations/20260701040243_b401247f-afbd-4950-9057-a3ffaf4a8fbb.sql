
ALTER TABLE public.coach_chat_messages
  ADD COLUMN IF NOT EXISTS reply_to_id uuid REFERENCES public.coach_chat_messages(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS reply_snippet text,
  ADD COLUMN IF NOT EXISTS reply_sender text,
  ADD COLUMN IF NOT EXISTS edit_count integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS edited_at timestamptz;

CREATE TABLE IF NOT EXISTS public.coach_chat_mutes (
  sender_key text PRIMARY KEY,
  muted_until timestamptz NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.coach_chat_mutes TO authenticated;
GRANT SELECT ON public.coach_chat_mutes TO anon;
GRANT ALL ON public.coach_chat_mutes TO service_role;

ALTER TABLE public.coach_chat_mutes ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "coach_chat_mutes_all" ON public.coach_chat_mutes;
CREATE POLICY "coach_chat_mutes_all" ON public.coach_chat_mutes FOR ALL USING (true) WITH CHECK (true);

ALTER PUBLICATION supabase_realtime ADD TABLE public.coach_chat_mutes;
