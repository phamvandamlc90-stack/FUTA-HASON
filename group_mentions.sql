-- Run after group_unread.sql.
CREATE OR REPLACE FUNCTION public.fhs_group_unread_mentions(p_token TEXT)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE me public.fhs_users; items JSONB; result JSONB;
BEGIN
  me := public._fhs_session_user(p_token);
  IF me.id IS NULL THEN RAISE EXCEPTION 'UNAUTHORIZED'; END IF;
  items := public.fhs_group_unread(p_token);
  SELECT coalesce(jsonb_agg(item || jsonb_build_object('mentionId', coalesce((
    SELECT max(m.id)
    FROM public.fhs_chat_group_messages m
    LEFT JOIN public.fhs_group_read r ON r.group_id = m.group_id AND r.user_id = me.id
    WHERE m.group_id = (item->>'groupId')::bigint AND m.sender_id <> me.id
      AND NOT m.recalled AND m.id > coalesce(r.through_id, 0)
      AND (m.body ~* '(^|[[:space:]])@all($|[[:space:],.!?:;])'
        OR EXISTS (
          SELECT 1 FROM regexp_split_to_table(lower(m.body), '[[:space:]]@|^@') AS part
          WHERE left(part, char_length(me.name)) = lower(me.name)
            AND (char_length(part) = char_length(me.name)
              OR substring(part from char_length(me.name)+1 for 1) ~ '[[:space:],.!?:;]')
        ) AND strpos(lower(m.body), '@' || lower(me.name)) > 0)
  ), 0))), '[]'::jsonb) INTO result FROM jsonb_array_elements(items) AS item;
  RETURN result;
END;
$$;
REVOKE ALL ON FUNCTION public.fhs_group_unread_mentions(TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.fhs_group_unread_mentions(TEXT) TO anon, authenticated;
NOTIFY pgrst, 'reload schema';
