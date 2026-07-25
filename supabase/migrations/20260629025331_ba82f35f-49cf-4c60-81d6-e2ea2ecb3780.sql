-- 1) Realtime: ensure full row payloads and add to publication
ALTER TABLE public.chat_messages REPLICA IDENTITY FULL;
ALTER TABLE public.chat_mutes REPLICA IDENTITY FULL;
ALTER TABLE public.app_settings REPLICA IDENTITY FULL;

DO $$
BEGIN
  BEGIN
    EXECUTE 'ALTER PUBLICATION supabase_realtime ADD TABLE public.chat_messages';
  EXCEPTION WHEN duplicate_object THEN NULL;
  END;
  BEGIN
    EXECUTE 'ALTER PUBLICATION supabase_realtime ADD TABLE public.chat_mutes';
  EXCEPTION WHEN duplicate_object THEN NULL;
  END;
  BEGIN
    EXECUTE 'ALTER PUBLICATION supabase_realtime ADD TABLE public.app_settings';
  EXCEPTION WHEN duplicate_object THEN NULL;
  END;
END $$;

-- 2) Rename verified_tasks keys + corrections values to new task names
CREATE OR REPLACE FUNCTION public._rename_eval_keys() RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  mp jsonb := jsonb_build_object(
    'Create 1 Icebreaker for Chat', 'Ice for chat on moderation',
    'Create 1 Icebreaker for Mail', 'Ice for mail on moderation',
    'Launch Icebreakers - Login', 'Launch Ice breaker (Login)',
    'Launch Icebreakers - Logout', 'Launch Ice breaker (Logout)',
    'Create 1 Newsfeed', 'Newsfeed on moderation',
    'Publish 1 Newsfeed', 'Newsfeed posted',
    'Clearing No Answer tab before you log out at 3:30 pm', 'Tab no answer (empty)',
    'Send Messages to all online RUs', 'Sent message to all RUs online',
    'Send Messages to all offline RUs', 'Sent message to all RUs who are in offline ( taking into account the limits)',
    'Send Follow-up message to online RU once after 20 minutes', 'Follow up while RU is online (if RU has not responded to the previous message)',
    'Send Mail to all RU with "2 Mail limits avaialble"', 'Send 1 mail to all RU with 2 mail available (each email must contain 5-7 photos)',
    'Address RU by name/attention to RU profile', 'Address by name/attention to RU profile'
  );
  r record;
  k text;
  v jsonb;
  new_obj jsonb;
  new_arr jsonb;
  item jsonb;
  s text;
BEGIN
  FOR r IN SELECT id, verified_tasks, corrections FROM public.admin_evaluations LOOP
    new_obj := '{}'::jsonb;
    FOR k, v IN SELECT * FROM jsonb_each(COALESCE(r.verified_tasks, '{}'::jsonb)) LOOP
      new_obj := new_obj || jsonb_build_object(COALESCE(mp->>k, k), v);
    END LOOP;

    new_arr := '[]'::jsonb;
    FOR item IN SELECT * FROM jsonb_array_elements(COALESCE(r.corrections, '[]'::jsonb)) LOOP
      s := item #>> '{}';
      new_arr := new_arr || to_jsonb(COALESCE(mp->>s, s));
    END LOOP;

    UPDATE public.admin_evaluations
       SET verified_tasks = new_obj, corrections = new_arr
     WHERE id = r.id;
  END LOOP;
END $$;

SELECT public._rename_eval_keys();
DROP FUNCTION public._rename_eval_keys();