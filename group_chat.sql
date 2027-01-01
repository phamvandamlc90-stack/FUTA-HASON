-- Run after the existing FUTA schema.
CREATE TABLE IF NOT EXISTS public.fhs_chat_groups (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  name TEXT NOT NULL CHECK (char_length(name) BETWEEN 1 AND 120),
  task_id TEXT REFERENCES public.fhs_tasks(id) ON DELETE SET NULL,
  created_by TEXT NOT NULL REFERENCES public.fhs_users(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS public.fhs_chat_group_members (
  group_id BIGINT REFERENCES public.fhs_chat_groups(id) ON DELETE CASCADE,
  user_id TEXT REFERENCES public.fhs_users(id) ON DELETE CASCADE,
  PRIMARY KEY (group_id, user_id)
);
CREATE TABLE IF NOT EXISTS public.fhs_chat_group_messages (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  group_id BIGINT NOT NULL REFERENCES public.fhs_chat_groups(id) ON DELETE CASCADE,
  sender_id TEXT NOT NULL REFERENCES public.fhs_users(id) ON DELETE CASCADE,
  body TEXT NOT NULL CHECK (char_length(body) BETWEEN 1 AND 4000),
  sent_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS fhs_group_messages_recent ON public.fhs_chat_group_messages(group_id, id DESC);
ALTER TABLE public.fhs_chat_groups ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.fhs_chat_group_members ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.fhs_chat_group_messages ENABLE ROW LEVEL SECURITY;

CREATE OR REPLACE FUNCTION public.fhs_group_sync(p_token TEXT, p_group BIGINT DEFAULT NULL)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE me public.fhs_users; groups_json JSONB; messages_json JSONB := '[]'::jsonb;
BEGIN
  me := public._fhs_session_user(p_token);
  IF me.id IS NULL THEN RAISE EXCEPTION 'UNAUTHORIZED'; END IF;
  SELECT coalesce(jsonb_agg(jsonb_build_object('id', g.id, 'name', g.name, 'taskId', g.task_id,
    'members', (SELECT jsonb_agg(m.user_id) FROM public.fhs_chat_group_members m WHERE m.group_id = g.id)) ORDER BY g.id DESC), '[]'::jsonb)
    INTO groups_json FROM public.fhs_chat_groups g
    WHERE EXISTS (SELECT 1 FROM public.fhs_chat_group_members m WHERE m.group_id = g.id AND m.user_id = me.id);
  IF p_group IS NOT NULL AND EXISTS (SELECT 1 FROM public.fhs_chat_group_members WHERE group_id = p_group AND user_id = me.id) THEN
    SELECT coalesce(jsonb_agg(jsonb_build_object('id', m.id, 'senderId', m.sender_id, 'body', m.body, 'time', m.sent_at) ORDER BY m.id), '[]'::jsonb)
      INTO messages_json FROM (SELECT * FROM public.fhs_chat_group_messages WHERE group_id = p_group ORDER BY id DESC LIMIT 100) m;
  END IF;
  RETURN jsonb_build_object('groups', groups_json, 'messages', messages_json);
END;
$$;

CREATE OR REPLACE FUNCTION public.fhs_group_create(p_token TEXT, p_name TEXT, p_members TEXT[], p_task TEXT DEFAULT NULL)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE me public.fhs_users; gid BIGINT; member TEXT;
BEGIN
  me := public._fhs_session_user(p_token);
  IF me.id IS NULL THEN RAISE EXCEPTION 'UNAUTHORIZED'; END IF;
  IF char_length(trim(coalesce(p_name, ''))) NOT BETWEEN 1 AND 120 THEN RAISE EXCEPTION 'Tên nhóm không hợp lệ'; END IF;
  IF p_task IS NOT NULL AND NOT EXISTS (SELECT 1 FROM public.fhs_tasks WHERE id = p_task) THEN RAISE EXCEPTION 'Công việc không tồn tại'; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.fhs_users WHERE id = ANY(coalesce(p_members, ARRAY[]::TEXT[])) AND id <> me.id AND status = 'active') THEN
    RAISE EXCEPTION 'Hãy chọn ít nhất một thành viên khác';
  END IF;
  INSERT INTO public.fhs_chat_groups(name, task_id, created_by) VALUES (trim(p_name), p_task, me.id) RETURNING id INTO gid;
  INSERT INTO public.fhs_chat_group_members(group_id, user_id) VALUES (gid, me.id);
  INSERT INTO public.fhs_chat_group_members(group_id, user_id)
    SELECT gid, id FROM public.fhs_users WHERE id = ANY(p_members) AND id <> me.id AND status = 'active';
  RETURN jsonb_build_object('id', gid);
END;
$$;

CREATE OR REPLACE FUNCTION public.fhs_group_send(p_token TEXT, p_group BIGINT, p_message TEXT)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE me public.fhs_users;
BEGIN
  me := public._fhs_session_user(p_token);
  IF me.id IS NULL OR NOT EXISTS (SELECT 1 FROM public.fhs_chat_group_members WHERE group_id = p_group AND user_id = me.id) THEN
    RAISE EXCEPTION 'Không thuộc nhóm';
  END IF;
  IF char_length(trim(coalesce(p_message, ''))) NOT BETWEEN 1 AND 4000 THEN RAISE EXCEPTION 'Tin nhắn không hợp lệ'; END IF;
  INSERT INTO public.fhs_chat_group_messages(group_id, sender_id, body) VALUES (p_group, me.id, trim(p_message));
  RETURN jsonb_build_object('ok', true);
END;
$$;
REVOKE ALL ON FUNCTION public.fhs_group_sync(TEXT, BIGINT) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.fhs_group_create(TEXT, TEXT, TEXT[], TEXT) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.fhs_group_send(TEXT, BIGINT, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.fhs_group_sync(TEXT, BIGINT), public.fhs_group_create(TEXT, TEXT, TEXT[], TEXT), public.fhs_group_send(TEXT, BIGINT, TEXT) TO anon, authenticated;
NOTIFY pgrst, 'reload schema';
