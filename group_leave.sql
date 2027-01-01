-- Run after group_chat.sql and chat_tools.sql.
ALTER TABLE public.fhs_chat_group_messages ADD COLUMN IF NOT EXISTS is_system BOOLEAN NOT NULL DEFAULT false;

CREATE OR REPLACE FUNCTION public.fhs_group_leave(p_token TEXT, p_group BIGINT)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE me public.fhs_users; creator TEXT; successor TEXT;
BEGIN
  me := public._fhs_session_user(p_token);
  IF me.id IS NULL THEN RAISE EXCEPTION 'UNAUTHORIZED'; END IF;
  SELECT created_by INTO creator FROM public.fhs_chat_groups WHERE id = p_group FOR UPDATE;
  IF NOT FOUND OR NOT EXISTS (SELECT 1 FROM public.fhs_chat_group_members WHERE group_id = p_group AND user_id = me.id) THEN
    RAISE EXCEPTION 'Không thuộc nhóm';
  END IF;
  INSERT INTO public.fhs_chat_group_messages(group_id, sender_id, body, is_system)
    VALUES (p_group, me.id, me.name || ' đã thoát nhóm.', true);
  DELETE FROM public.fhs_chat_group_members WHERE group_id = p_group AND user_id = me.id;
  IF creator = me.id THEN
    SELECT user_id INTO successor FROM public.fhs_chat_group_members WHERE group_id = p_group ORDER BY user_id LIMIT 1;
    IF successor IS NOT NULL THEN UPDATE public.fhs_chat_groups SET created_by = successor WHERE id = p_group; END IF;
  END IF;
  RETURN jsonb_build_object('ok', true);
END;
$$;

CREATE OR REPLACE FUNCTION public.fhs_group_history_events(p_token TEXT, p_group BIGINT)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE history JSONB; result JSONB;
BEGIN
  history := public.fhs_chat_history(p_token, 'group', p_group::text);
  SELECT coalesce(jsonb_agg(entry || jsonb_build_object('system', coalesce(m.is_system, false)) ORDER BY ord), '[]'::jsonb)
    INTO result FROM jsonb_array_elements(history) WITH ORDINALITY AS h(entry, ord)
    LEFT JOIN public.fhs_chat_group_messages m ON m.id = (entry->>'id')::bigint AND m.group_id = p_group;
  RETURN result;
END;
$$;

CREATE OR REPLACE FUNCTION public.fhs_group_kick(p_token TEXT, p_group BIGINT, p_user TEXT)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE me public.fhs_users; creator TEXT; removed_name TEXT;
BEGIN
  me := public._fhs_session_user(p_token);
  IF me.id IS NULL THEN RAISE EXCEPTION 'UNAUTHORIZED'; END IF;
  SELECT created_by INTO creator FROM public.fhs_chat_groups WHERE id = p_group FOR UPDATE;
  IF NOT FOUND OR creator <> me.id THEN RAISE EXCEPTION 'Chỉ trưởng nhóm được mời thành viên ra khỏi nhóm'; END IF;
  IF p_user = me.id THEN RAISE EXCEPTION 'Hãy dùng Thoát nhóm'; END IF;
  SELECT u.name INTO removed_name FROM public.fhs_chat_group_members m
    JOIN public.fhs_users u ON u.id = m.user_id WHERE m.group_id = p_group AND m.user_id = p_user;
  IF NOT FOUND THEN RAISE EXCEPTION 'Thành viên không còn trong nhóm'; END IF;
  INSERT INTO public.fhs_chat_group_messages(group_id, sender_id, body, is_system)
    VALUES (p_group, me.id, me.name || ' đã mời ' || removed_name || ' ra khỏi nhóm.', true);
  DELETE FROM public.fhs_chat_group_members WHERE group_id = p_group AND user_id = p_user;
  RETURN jsonb_build_object('ok', true);
END;
$$;
CREATE OR REPLACE FUNCTION public.fhs_group_invite(p_token TEXT, p_group BIGINT, p_users TEXT[])
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE me public.fhs_users; person public.fhs_users;
BEGIN
  me := public._fhs_session_user(p_token);
  IF me.id IS NULL THEN RAISE EXCEPTION 'UNAUTHORIZED'; END IF;
  PERFORM 1 FROM public.fhs_chat_groups WHERE id = p_group FOR UPDATE;
  IF NOT FOUND OR NOT EXISTS (SELECT 1 FROM public.fhs_chat_group_members WHERE group_id = p_group AND user_id = me.id) THEN
    RAISE EXCEPTION 'Không thuộc nhóm';
  END IF;
  FOR person IN SELECT u.* FROM public.fhs_users u
    WHERE u.id = ANY(coalesce(p_users, ARRAY[]::text[])) AND u.status = 'active'
      AND NOT EXISTS (SELECT 1 FROM public.fhs_chat_group_members m WHERE m.group_id = p_group AND m.user_id = u.id)
  LOOP
    INSERT INTO public.fhs_chat_group_members(group_id, user_id) VALUES (p_group, person.id);
    INSERT INTO public.fhs_chat_group_messages(group_id, sender_id, body, is_system)
      VALUES (p_group, me.id, me.name || ' đã mời ' || person.name || ' vào nhóm.', true);
  END LOOP;
  RETURN jsonb_build_object('ok', true);
END;
$$;
REVOKE ALL ON FUNCTION public.fhs_group_leave(TEXT,BIGINT), public.fhs_group_history_events(TEXT,BIGINT), public.fhs_group_kick(TEXT,BIGINT,TEXT), public.fhs_group_invite(TEXT,BIGINT,TEXT[]) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.fhs_group_leave(TEXT,BIGINT), public.fhs_group_history_events(TEXT,BIGINT), public.fhs_group_kick(TEXT,BIGINT,TEXT), public.fhs_group_invite(TEXT,BIGINT,TEXT[]) TO anon, authenticated;
NOTIFY pgrst, 'reload schema';
