-- Run after direct_clear.sql, chat_tools.sql, group_leave.sql and unread scripts.
CREATE TABLE IF NOT EXISTS public.fhs_chat_replies (
  kind TEXT NOT NULL CHECK (kind IN ('direct','group')),
  message_id BIGINT NOT NULL, original_id BIGINT NOT NULL,
  PRIMARY KEY(kind,message_id)
);
CREATE TABLE IF NOT EXISTS public.fhs_chat_reactions (
  kind TEXT NOT NULL CHECK (kind IN ('direct','group')),
  message_id BIGINT NOT NULL, user_id TEXT NOT NULL REFERENCES public.fhs_users(id) ON DELETE CASCADE,
  reaction TEXT NOT NULL CHECK (reaction IN ('like','heart','angry')),
  PRIMARY KEY(kind,message_id,user_id)
);
ALTER TABLE public.fhs_chat_replies ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.fhs_chat_reactions ENABLE ROW LEVEL SECURITY;

CREATE OR REPLACE FUNCTION public._fhs_chat_ref(p_user TEXT, p_kind TEXT, p_target TEXT, p_id BIGINT)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE result JSONB;
BEGIN
  IF p_kind = 'direct' THEN
    SELECT jsonb_build_object('id',m.id,'senderId',m.sender_id,'body',CASE WHEN m.recalled THEN '' ELSE left(m.body,180) END,
      'recalled',m.recalled,'time',m.sent_at) INTO result FROM public.fhs_direct_messages m
    WHERE m.id = p_id AND ((m.sender_id = p_user AND m.recipient_id = p_target) OR
      (m.sender_id = p_target AND m.recipient_id = p_user))
      AND m.id > coalesce((SELECT through_id FROM public.fhs_direct_cleared WHERE user_id = p_user AND peer_id = p_target),0);
  ELSIF p_kind = 'group' THEN
    SELECT jsonb_build_object('id',m.id,'senderId',m.sender_id,'body',CASE WHEN m.recalled THEN '' ELSE left(m.body,180) END,
      'recalled',m.recalled,'time',m.sent_at) INTO result FROM public.fhs_chat_group_messages m
    WHERE m.id = p_id AND m.group_id::text = p_target AND EXISTS (
      SELECT 1 FROM public.fhs_chat_group_members WHERE group_id = m.group_id AND user_id = p_user);
  END IF;
  RETURN result;
END;
$$;

CREATE OR REPLACE FUNCTION public.fhs_chat_history_enriched(p_token TEXT, p_kind TEXT, p_target TEXT)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE me public.fhs_users; history JSONB; result JSONB;
BEGIN
  me := public._fhs_session_user(p_token);
  IF me.id IS NULL THEN RAISE EXCEPTION 'UNAUTHORIZED'; END IF;
  IF p_kind = 'group' THEN history := public.fhs_group_history_events(p_token,p_target::bigint);
  ELSE history := public.fhs_chat_history(p_token,p_kind,p_target); END IF;
  SELECT coalesce(jsonb_agg(item || jsonb_build_object(
    'reply', CASE WHEN r.original_id IS NOT NULL THEN public._fhs_chat_ref(me.id,p_kind,p_target,r.original_id) END,
    'reactions', coalesce((SELECT jsonb_agg(jsonb_build_object('type',z.reaction,'count',z.total,'mine',z.mine))
      FROM (SELECT reaction,count(*) AS total,bool_or(user_id = me.id) AS mine FROM public.fhs_chat_reactions
        WHERE kind = p_kind AND message_id = (item->>'id')::bigint GROUP BY reaction) z),'[]'::jsonb)
    ) ORDER BY ord),'[]'::jsonb) INTO result
  FROM jsonb_array_elements(history) WITH ORDINALITY AS h(item,ord)
  LEFT JOIN public.fhs_chat_replies r ON r.kind = p_kind AND r.message_id = (item->>'id')::bigint;
  RETURN result;
END;
$$;

CREATE OR REPLACE FUNCTION public.fhs_chat_reply_send(p_token TEXT, p_kind TEXT, p_target TEXT, p_original BIGINT, p_body TEXT)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE me public.fhs_users; original JSONB; mid BIGINT;
BEGIN
  me := public._fhs_session_user(p_token);
  IF me.id IS NULL THEN RAISE EXCEPTION 'UNAUTHORIZED'; END IF;
  original := public._fhs_chat_ref(me.id,p_kind,p_target,p_original);
  IF original IS NULL OR coalesce((original->>'recalled')::boolean,false) THEN RAISE EXCEPTION 'Không tìm thấy tin gốc'; END IF;
  IF char_length(trim(coalesce(p_body,''))) NOT BETWEEN 1 AND 4000 THEN RAISE EXCEPTION 'Tin nhắn không hợp lệ'; END IF;
  IF p_kind = 'direct' THEN
    INSERT INTO public.fhs_direct_messages(sender_id,recipient_id,body) VALUES (me.id,p_target,trim(p_body)) RETURNING id INTO mid;
  ELSIF p_kind = 'group' THEN
    INSERT INTO public.fhs_chat_group_messages(group_id,sender_id,body) VALUES (p_target::bigint,me.id,trim(p_body)) RETURNING id INTO mid;
  ELSE RAISE EXCEPTION 'Loại chat không hợp lệ'; END IF;
  INSERT INTO public.fhs_chat_replies(kind,message_id,original_id) VALUES (p_kind,mid,p_original);
  RETURN jsonb_build_object('id',mid);
END;
$$;

CREATE OR REPLACE FUNCTION public.fhs_chat_react(p_token TEXT, p_kind TEXT, p_target TEXT, p_message BIGINT, p_reaction TEXT)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE me public.fhs_users; item JSONB; previous TEXT;
BEGIN
  me := public._fhs_session_user(p_token);
  IF me.id IS NULL THEN RAISE EXCEPTION 'UNAUTHORIZED'; END IF;
  item := public._fhs_chat_ref(me.id,p_kind,p_target,p_message);
  IF item IS NULL OR coalesce((item->>'recalled')::boolean,false) THEN RAISE EXCEPTION 'Không tìm thấy tin nhắn'; END IF;
  IF p_reaction NOT IN ('like','heart','angry') OR p_reaction IS NULL THEN RAISE EXCEPTION 'Biểu cảm không hợp lệ'; END IF;
  SELECT reaction INTO previous FROM public.fhs_chat_reactions WHERE kind = p_kind AND message_id = p_message AND user_id = me.id;
  IF previous = p_reaction THEN
    DELETE FROM public.fhs_chat_reactions WHERE kind = p_kind AND message_id = p_message AND user_id = me.id;
  ELSE
    INSERT INTO public.fhs_chat_reactions(kind,message_id,user_id,reaction) VALUES (p_kind,p_message,me.id,p_reaction)
      ON CONFLICT(kind,message_id,user_id) DO UPDATE SET reaction = excluded.reaction;
  END IF;
  RETURN jsonb_build_object('ok',true);
END;
$$;

CREATE OR REPLACE FUNCTION public.fhs_chat_original(p_token TEXT, p_kind TEXT, p_target TEXT, p_id BIGINT)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE me public.fhs_users;
BEGIN
  me := public._fhs_session_user(p_token);
  IF me.id IS NULL THEN RAISE EXCEPTION 'UNAUTHORIZED'; END IF;
  RETURN public._fhs_chat_ref(me.id,p_kind,p_target,p_id);
END;
$$;
CREATE OR REPLACE FUNCTION public.fhs_chat_inbox(p_token TEXT)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE me public.fhs_users; d JSONB; g JSONB; rd JSONB; rg JSONB;
BEGIN
  me := public._fhs_session_user(p_token);
  IF me.id IS NULL THEN RAISE EXCEPTION 'UNAUTHORIZED'; END IF;
  SELECT coalesce(jsonb_agg(x || jsonb_build_object('latestAt',m.sent_at,'preview',left(m.body,120)) ORDER BY m.sent_at DESC),'[]'::jsonb)
    INTO d FROM jsonb_array_elements(public.fhs_direct_unread(p_token)) x
    JOIN public.fhs_direct_messages m ON m.id = (x->>'latestId')::bigint;
  SELECT coalesce(jsonb_agg(x || jsonb_build_object('latestAt',m.sent_at,'preview',left(m.body,120)) ORDER BY m.sent_at DESC),'[]'::jsonb)
    INTO g FROM jsonb_array_elements(public.fhs_group_unread_mentions(p_token)) x
    JOIN public.fhs_chat_group_messages m ON m.id = (x->>'latestId')::bigint;
  SELECT coalesce(jsonb_agg(jsonb_build_object('peerId',peer,'latestAt',latest) ORDER BY latest DESC),'[]'::jsonb)
    INTO rd FROM (
      SELECT CASE WHEN sender_id = me.id THEN recipient_id ELSE sender_id END AS peer, max(sent_at) AS latest
      FROM public.fhs_direct_messages m
      WHERE (sender_id = me.id OR recipient_id = me.id) AND NOT recalled
        AND id > coalesce((SELECT through_id FROM public.fhs_direct_cleared c WHERE c.user_id = me.id
          AND c.peer_id = CASE WHEN m.sender_id = me.id THEN m.recipient_id ELSE m.sender_id END),0)
      GROUP BY 1
    ) recent;
  SELECT coalesce(jsonb_agg(jsonb_build_object('groupId',group_id,'latestAt',latest) ORDER BY latest DESC),'[]'::jsonb)
    INTO rg FROM (
      SELECT m.group_id,max(m.sent_at) AS latest FROM public.fhs_chat_group_messages m
      JOIN public.fhs_chat_group_members member ON member.group_id = m.group_id AND member.user_id = me.id
      WHERE NOT m.recalled GROUP BY m.group_id
    ) recent;
  RETURN jsonb_build_object('direct',d,'groups',g,'recentDirect',rd,'recentGroups',rg);
END;
$$;
REVOKE ALL ON FUNCTION public._fhs_chat_ref(TEXT,TEXT,TEXT,BIGINT), public.fhs_chat_history_enriched(TEXT,TEXT,TEXT),
  public.fhs_chat_reply_send(TEXT,TEXT,TEXT,BIGINT,TEXT), public.fhs_chat_react(TEXT,TEXT,TEXT,BIGINT,TEXT),
  public.fhs_chat_original(TEXT,TEXT,TEXT,BIGINT), public.fhs_chat_inbox(TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.fhs_chat_history_enriched(TEXT,TEXT,TEXT),
  public.fhs_chat_reply_send(TEXT,TEXT,TEXT,BIGINT,TEXT), public.fhs_chat_react(TEXT,TEXT,TEXT,BIGINT,TEXT),
  public.fhs_chat_original(TEXT,TEXT,TEXT,BIGINT), public.fhs_chat_inbox(TEXT) TO anon, authenticated;
NOTIFY pgrst, 'reload schema';
