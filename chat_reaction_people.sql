-- Run after chat_replies_reactions.sql.
CREATE OR REPLACE FUNCTION public.fhs_chat_reaction_people(p_token TEXT, p_kind TEXT, p_target TEXT, p_message BIGINT)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE me public.fhs_users; item JSONB; result JSONB;
BEGIN
  me := public._fhs_session_user(p_token);
  IF me.id IS NULL THEN RAISE EXCEPTION 'UNAUTHORIZED'; END IF;
  item := public._fhs_chat_ref(me.id,p_kind,p_target,p_message);
  IF item IS NULL OR coalesce((item->>'recalled')::boolean,false) THEN RAISE EXCEPTION 'Không tìm thấy tin nhắn'; END IF;
  SELECT coalesce(jsonb_agg(jsonb_build_object('userId',u.id,'name',u.name,'reaction',r.reaction)
    ORDER BY u.name),'[]'::jsonb) INTO result
  FROM public.fhs_chat_reactions r JOIN public.fhs_users u ON u.id = r.user_id
  WHERE r.kind = p_kind AND r.message_id = p_message;
  RETURN result;
END;
$$;
REVOKE ALL ON FUNCTION public.fhs_chat_reaction_people(TEXT,TEXT,TEXT,BIGINT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.fhs_chat_reaction_people(TEXT,TEXT,TEXT,BIGINT) TO anon, authenticated;
NOTIFY pgrst, 'reload schema';
