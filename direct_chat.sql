-- Run once in Supabase SQL Editor after the existing schema.
CREATE TABLE IF NOT EXISTS public.fhs_presence (
  user_id TEXT PRIMARY KEY REFERENCES public.fhs_users(id) ON DELETE CASCADE,
  last_seen TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS public.fhs_direct_messages (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  sender_id TEXT NOT NULL REFERENCES public.fhs_users(id) ON DELETE CASCADE,
  recipient_id TEXT NOT NULL REFERENCES public.fhs_users(id) ON DELETE CASCADE,
  body TEXT NOT NULL CHECK (char_length(body) BETWEEN 1 AND 4000),
  sent_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS fhs_direct_pair_time ON public.fhs_direct_messages(sender_id, recipient_id, id DESC);
ALTER TABLE public.fhs_presence ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.fhs_direct_messages ENABLE ROW LEVEL SECURITY;

CREATE OR REPLACE FUNCTION public.fhs_direct_sync(p_token TEXT, p_peer TEXT DEFAULT NULL)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  me public.fhs_users;
  presence JSONB;
  messages JSONB := '[]'::jsonb;
BEGIN
  me := public._fhs_session_user(p_token);
  IF me.id IS NULL THEN RAISE EXCEPTION 'UNAUTHORIZED'; END IF;
  INSERT INTO public.fhs_presence(user_id, last_seen) VALUES (me.id, now())
    ON CONFLICT (user_id) DO UPDATE SET last_seen = excluded.last_seen;
  SELECT coalesce(jsonb_agg(jsonb_build_object('userId', p.user_id, 'online', p.last_seen > now() - interval '60 seconds')), '[]'::jsonb)
    INTO presence FROM public.fhs_presence p;
  IF p_peer IS NOT NULL AND EXISTS (SELECT 1 FROM public.fhs_users WHERE id = p_peer AND id <> me.id) THEN
    SELECT coalesce(jsonb_agg(jsonb_build_object('id', m.id, 'senderId', m.sender_id, 'body', m.body, 'time', m.sent_at) ORDER BY m.id), '[]'::jsonb)
      INTO messages FROM (
        SELECT * FROM public.fhs_direct_messages
        WHERE (sender_id = me.id AND recipient_id = p_peer) OR (sender_id = p_peer AND recipient_id = me.id)
        ORDER BY id DESC LIMIT 100
      ) m;
  END IF;
  RETURN jsonb_build_object('presence', presence, 'messages', messages);
END;
$$;

CREATE OR REPLACE FUNCTION public.fhs_direct_send(p_token TEXT, p_peer TEXT, p_message TEXT)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE me public.fhs_users;
BEGIN
  me := public._fhs_session_user(p_token);
  IF me.id IS NULL THEN RAISE EXCEPTION 'UNAUTHORIZED'; END IF;
  IF p_peer = me.id OR NOT EXISTS (SELECT 1 FROM public.fhs_users WHERE id = p_peer AND status = 'active') THEN
    RAISE EXCEPTION 'Thành viên không khả dụng';
  END IF;
  IF char_length(trim(coalesce(p_message, ''))) NOT BETWEEN 1 AND 4000 THEN
    RAISE EXCEPTION 'Tin nhắn phải có từ 1 đến 4000 ký tự';
  END IF;
  INSERT INTO public.fhs_direct_messages(sender_id, recipient_id, body) VALUES (me.id, p_peer, trim(p_message));
  RETURN jsonb_build_object('ok', true);
END;
$$;
REVOKE ALL ON FUNCTION public.fhs_direct_sync(TEXT, TEXT) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.fhs_direct_send(TEXT, TEXT, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.fhs_direct_sync(TEXT, TEXT) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.fhs_direct_send(TEXT, TEXT, TEXT) TO anon, authenticated;
NOTIFY pgrst, 'reload schema';
