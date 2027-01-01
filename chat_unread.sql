-- Run after direct_chat.sql.
CREATE TABLE IF NOT EXISTS public.fhs_direct_read (
  user_id TEXT REFERENCES public.fhs_users(id) ON DELETE CASCADE,
  peer_id TEXT REFERENCES public.fhs_users(id) ON DELETE CASCADE,
  through_id BIGINT NOT NULL DEFAULT 0,
  PRIMARY KEY (user_id, peer_id)
);
ALTER TABLE public.fhs_direct_read ENABLE ROW LEVEL SECURITY;

CREATE OR REPLACE FUNCTION public.fhs_direct_unread(p_token TEXT)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE me public.fhs_users; result JSONB;
BEGIN
  me := public._fhs_session_user(p_token);
  IF me.id IS NULL THEN RAISE EXCEPTION 'UNAUTHORIZED'; END IF;
  SELECT coalesce(jsonb_agg(jsonb_build_object('peerId', x.sender_id, 'count', x.total, 'latestId', x.latest) ORDER BY x.latest DESC), '[]'::jsonb)
  INTO result FROM (
    SELECT m.sender_id, count(*) AS total, max(m.id) AS latest
    FROM public.fhs_direct_messages m
    LEFT JOIN public.fhs_direct_read r ON r.user_id = me.id AND r.peer_id = m.sender_id
    WHERE m.recipient_id = me.id AND m.id > coalesce(r.through_id, 0) AND NOT m.recalled
    GROUP BY m.sender_id
  ) x;
  RETURN result;
END;
$$;
CREATE OR REPLACE FUNCTION public.fhs_direct_read_mark(p_token TEXT, p_peer TEXT, p_through BIGINT)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE me public.fhs_users;
BEGIN
  me := public._fhs_session_user(p_token);
  IF me.id IS NULL THEN RAISE EXCEPTION 'UNAUTHORIZED'; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.fhs_direct_messages WHERE id = p_through AND sender_id = p_peer AND recipient_id = me.id) THEN
    RAISE EXCEPTION 'Tin nhắn không tồn tại';
  END IF;
  INSERT INTO public.fhs_direct_read(user_id, peer_id, through_id) VALUES (me.id, p_peer, p_through)
  ON CONFLICT (user_id, peer_id) DO UPDATE SET through_id = greatest(fhs_direct_read.through_id, excluded.through_id);
  RETURN jsonb_build_object('ok', true);
END;
$$;
REVOKE ALL ON FUNCTION public.fhs_direct_unread(TEXT), public.fhs_direct_read_mark(TEXT,TEXT,BIGINT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.fhs_direct_unread(TEXT), public.fhs_direct_read_mark(TEXT,TEXT,BIGINT) TO anon, authenticated;
NOTIFY pgrst, 'reload schema';

-- Run after group_chat.sql and chat_tools.sql.
CREATE TABLE IF NOT EXISTS public.fhs_group_read (
  user_id TEXT REFERENCES public.fhs_users(id) ON DELETE CASCADE,
  group_id BIGINT REFERENCES public.fhs_chat_groups(id) ON DELETE CASCADE,
  through_id BIGINT NOT NULL DEFAULT 0,
  PRIMARY KEY (user_id, group_id)
);
ALTER TABLE public.fhs_group_read ENABLE ROW LEVEL SECURITY;
CREATE OR REPLACE FUNCTION public.fhs_group_unread(p_token TEXT)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE me public.fhs_users; result JSONB;
BEGIN
  me := public._fhs_session_user(p_token);
  IF me.id IS NULL THEN RAISE EXCEPTION 'UNAUTHORIZED'; END IF;
  SELECT coalesce(jsonb_agg(jsonb_build_object('groupId', x.group_id, 'name', x.name, 'count', x.total, 'latestId', x.latest) ORDER BY x.latest DESC), '[]'::jsonb)
  INTO result FROM (
    SELECT g.id AS group_id, g.name, count(*) AS total, max(m.id) AS latest
    FROM public.fhs_chat_group_members member
    JOIN public.fhs_chat_groups g ON g.id = member.group_id
    JOIN public.fhs_chat_group_messages m ON m.group_id = g.id
    LEFT JOIN public.fhs_group_read r ON r.user_id = me.id AND r.group_id = g.id
    WHERE member.user_id = me.id AND m.sender_id <> me.id AND NOT m.recalled AND m.id > coalesce(r.through_id, 0)
    GROUP BY g.id, g.name
  ) x;
  RETURN result;
END;
$$;
CREATE OR REPLACE FUNCTION public.fhs_group_read_mark(p_token TEXT, p_group BIGINT, p_through BIGINT)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE me public.fhs_users;
BEGIN
  me := public._fhs_session_user(p_token);
  IF me.id IS NULL OR NOT EXISTS (SELECT 1 FROM public.fhs_chat_group_members WHERE user_id = me.id AND group_id = p_group)
    OR NOT EXISTS (SELECT 1 FROM public.fhs_chat_group_messages WHERE id = p_through AND group_id = p_group) THEN
    RAISE EXCEPTION 'Tin nhắn không tồn tại';
  END IF;
  INSERT INTO public.fhs_group_read(user_id, group_id, through_id) VALUES (me.id, p_group, p_through)
  ON CONFLICT (user_id, group_id) DO UPDATE SET through_id = greatest(fhs_group_read.through_id, excluded.through_id);
  RETURN jsonb_build_object('ok', true);
END;
$$;
REVOKE ALL ON FUNCTION public.fhs_group_unread(TEXT), public.fhs_group_read_mark(TEXT,BIGINT,BIGINT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.fhs_group_unread(TEXT), public.fhs_group_read_mark(TEXT,BIGINT,BIGINT) TO anon, authenticated;
NOTIFY pgrst, 'reload schema';
