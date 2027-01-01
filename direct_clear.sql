-- Run after chat_tools.sql. Clearing a conversation affects only the current account.
CREATE TABLE IF NOT EXISTS public.fhs_direct_cleared (
  user_id TEXT REFERENCES public.fhs_users(id) ON DELETE CASCADE,
  peer_id TEXT REFERENCES public.fhs_users(id) ON DELETE CASCADE,
  through_id BIGINT NOT NULL DEFAULT 0,
  PRIMARY KEY (user_id, peer_id)
);
ALTER TABLE public.fhs_direct_cleared ENABLE ROW LEVEL SECURITY;
CREATE OR REPLACE FUNCTION public.fhs_direct_clear(p_token TEXT, p_peer TEXT)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE me public.fhs_users; cutoff BIGINT;
BEGIN
  me := public._fhs_session_user(p_token);
  IF me.id IS NULL OR p_peer = me.id OR NOT EXISTS (SELECT 1 FROM public.fhs_users WHERE id = p_peer) THEN
    RAISE EXCEPTION 'Cuộc trò chuyện không hợp lệ';
  END IF;
  SELECT coalesce(max(id), 0) INTO cutoff FROM public.fhs_direct_messages
    WHERE (sender_id = me.id AND recipient_id = p_peer) OR (sender_id = p_peer AND recipient_id = me.id);
  INSERT INTO public.fhs_direct_cleared(user_id, peer_id, through_id) VALUES (me.id, p_peer, cutoff)
    ON CONFLICT (user_id, peer_id) DO UPDATE SET through_id = greatest(fhs_direct_cleared.through_id, excluded.through_id);
  INSERT INTO public.fhs_direct_read(user_id, peer_id, through_id) VALUES (me.id, p_peer, cutoff)
    ON CONFLICT (user_id, peer_id) DO UPDATE SET through_id = greatest(fhs_direct_read.through_id, excluded.through_id);
  RETURN jsonb_build_object('ok', true);
END;
$$;
REVOKE ALL ON FUNCTION public.fhs_direct_clear(TEXT,TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.fhs_direct_clear(TEXT,TEXT) TO anon, authenticated;
NOTIFY pgrst, 'reload schema';

CREATE OR REPLACE FUNCTION public.fhs_chat_history(p_token TEXT, p_kind TEXT, p_target TEXT)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE me public.fhs_users; result JSONB;
BEGIN
  me := public._fhs_session_user(p_token);
  IF me.id IS NULL THEN RAISE EXCEPTION 'UNAUTHORIZED'; END IF;
  IF p_kind = 'direct' THEN
    SELECT coalesce(jsonb_agg(jsonb_build_object('id', m.id, 'senderId', m.sender_id, 'time', m.sent_at,
      'body', CASE WHEN m.recalled THEN '' ELSE m.body END, 'recalled', m.recalled,
      'file', CASE WHEN NOT m.recalled AND f.id IS NOT NULL THEN jsonb_build_object('id', f.id, 'name', f.name, 'mime', f.mime) END) ORDER BY m.id), '[]'::jsonb)
      INTO result FROM (
        SELECT d.* FROM public.fhs_direct_messages d
        WHERE ((d.sender_id = me.id AND d.recipient_id = p_target) OR (d.sender_id = p_target AND d.recipient_id = me.id))
          AND d.id > coalesce((SELECT c.through_id FROM public.fhs_direct_cleared c WHERE c.user_id = me.id AND c.peer_id = p_target), 0)
        ORDER BY d.id DESC LIMIT 100
      ) m LEFT JOIN public.fhs_chat_files f ON f.id = m.attachment_id;
  ELSIF p_kind = 'group' THEN
    IF NOT EXISTS (SELECT 1 FROM public.fhs_chat_group_members WHERE group_id::text = p_target AND user_id = me.id) THEN RAISE EXCEPTION 'Không thuộc nhóm'; END IF;
    SELECT coalesce(jsonb_agg(jsonb_build_object('id', m.id, 'senderId', m.sender_id, 'time', m.sent_at,
      'body', CASE WHEN m.recalled THEN '' ELSE m.body END, 'recalled', m.recalled,
      'file', CASE WHEN NOT m.recalled AND f.id IS NOT NULL THEN jsonb_build_object('id', f.id, 'name', f.name, 'mime', f.mime) END) ORDER BY m.id), '[]'::jsonb)
      INTO result FROM (SELECT * FROM public.fhs_chat_group_messages WHERE group_id::text = p_target ORDER BY id DESC LIMIT 100) m
      LEFT JOIN public.fhs_chat_files f ON f.id = m.attachment_id;
  ELSE RAISE EXCEPTION 'Loại chat không hợp lệ'; END IF;
  RETURN result;
END;
$$;
NOTIFY pgrst, 'reload schema';
