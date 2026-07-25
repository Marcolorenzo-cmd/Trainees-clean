
CREATE TABLE public.coach_chat_messages (
  id UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  sender_key TEXT NOT NULL,
  sender_name TEXT NOT NULL,
  is_root BOOLEAN NOT NULL DEFAULT false,
  body TEXT NOT NULL DEFAULT '',
  image_url TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.coach_chat_messages TO anon, authenticated;
GRANT ALL ON public.coach_chat_messages TO service_role;
ALTER TABLE public.coach_chat_messages ENABLE ROW LEVEL SECURITY;
CREATE POLICY "open coach_chat_messages" ON public.coach_chat_messages FOR ALL USING (true) WITH CHECK (true);
ALTER PUBLICATION supabase_realtime ADD TABLE public.coach_chat_messages;
CREATE INDEX coach_chat_messages_created_at_idx ON public.coach_chat_messages (created_at);
