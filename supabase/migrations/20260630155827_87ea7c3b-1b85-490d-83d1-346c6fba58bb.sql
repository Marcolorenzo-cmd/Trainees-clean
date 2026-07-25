CREATE TABLE public.chat_reads (
  message_id uuid NOT NULL REFERENCES public.chat_messages(id) ON DELETE CASCADE,
  trainee_id uuid NOT NULL REFERENCES public.trainees(id) ON DELETE CASCADE,
  reader_name text NOT NULL,
  read_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (message_id, trainee_id)
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.chat_reads TO anon, authenticated;
GRANT ALL ON public.chat_reads TO service_role;
ALTER TABLE public.chat_reads ENABLE ROW LEVEL SECURITY;
CREATE POLICY "open chat_reads" ON public.chat_reads FOR ALL USING (true) WITH CHECK (true);
ALTER PUBLICATION supabase_realtime ADD TABLE public.chat_reads;
CREATE INDEX chat_reads_message_idx ON public.chat_reads(message_id);