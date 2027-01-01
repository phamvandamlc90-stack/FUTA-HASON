-- Run after direct_chat.sql and group_chat.sql.
CREATE TABLE IF NOT EXISTS public.fhs_chat_files (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  name TEXT NOT NULL, mime TEXT NOT NULL, data_base64 TEXT NOT NULL
);
ALTER TABLE public.fhs_chat_files ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.fhs_direct_messages ADD COLUMN IF NOT EXISTS attachment_id BIGINT REFERENCES public.fhs_chat_files(id) ON DELETE SET NULL;
ALTER TABLE public.fhs_direct_messages ADD COLUMN IF NOT EXISTS recalled BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE public.fhs_chat_group_messages ADD COLUMN IF NOT EXISTS attachment_id BIGINT REFERENCES public.fhs_chat_files(id) ON DELETE SET NULL;
ALTER TABLE public.fhs_chat_group_messages ADD COLUMN IF NOT EXISTS recalled BOOLEAN NOT NULL DEFAULT false;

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
      INTO result FROM (SELECT * FROM public.fhs_direct_messages WHERE
        (sender_id = me.id AND recipient_id = p_target) OR (sender_id = p_target AND recipient_id = me.id)
        ORDER BY id DESC LIMIT 100) m LEFT JOIN public.fhs_chat_files f ON f.id = m.attachment_id;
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

CREATE OR REPLACE FUNCTION public.fhs_chat_file_send(p_token TEXT, p_kind TEXT, p_target TEXT, p_body TEXT, p_name TEXT, p_mime TEXT, p_data TEXT)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE me public.fhs_users; fid BIGINT;
BEGIN
  me := public._fhs_session_user(p_token);
  IF me.id IS NULL THEN RAISE EXCEPTION 'UNAUTHORIZED'; END IF;
  IF char_length(coalesce(p_data, '')) NOT BETWEEN 1 AND 4194304 THEN RAISE EXCEPTION 'Tệp tối đa 3 MB'; END IF;
  IF char_length(coalesce(p_body, '')) > 4000 THEN RAISE EXCEPTION 'Tin nhắn quá dài'; END IF;
  IF p_kind = 'direct' THEN
    IF p_target = me.id OR NOT EXISTS (SELECT 1 FROM public.fhs_users WHERE id = p_target AND status = 'active') THEN RAISE EXCEPTION 'Thành viên không hợp lệ'; END IF;
  ELSIF p_kind = 'group' THEN
    IF NOT EXISTS (SELECT 1 FROM public.fhs_chat_group_members WHERE group_id::text = p_target AND user_id = me.id) THEN RAISE EXCEPTION 'Không thuộc nhóm'; END IF;
  ELSE RAISE EXCEPTION 'Loại chat không hợp lệ'; END IF;
  INSERT INTO public.fhs_chat_files(name, mime, data_base64) VALUES (left(coalesce(nullif(p_name,''),'tep'), 200), left(coalesce(p_mime,'application/octet-stream'), 100), p_data) RETURNING id INTO fid;
  IF p_kind = 'direct' THEN
    INSERT INTO public.fhs_direct_messages(sender_id, recipient_id, body, attachment_id) VALUES (me.id, p_target, coalesce(nullif(trim(p_body),''), '[Tệp đính kèm]'), fid);
  ELSE
    INSERT INTO public.fhs_chat_group_messages(group_id, sender_id, body, attachment_id) VALUES (p_target::bigint, me.id, coalesce(nullif(trim(p_body),''), '[Tệp đính kèm]'), fid);
  END IF;
  RETURN jsonb_build_object('ok', true);
END;
$$;

CREATE OR REPLACE FUNCTION public.fhs_chat_file_get(p_token TEXT, p_file BIGINT)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE me public.fhs_users; f public.fhs_chat_files;
BEGIN
  me := public._fhs_session_user(p_token);
  IF me.id IS NULL OR NOT (EXISTS (SELECT 1 FROM public.fhs_direct_messages WHERE attachment_id = p_file AND NOT recalled AND (sender_id = me.id OR recipient_id = me.id))
    OR EXISTS (SELECT 1 FROM public.fhs_chat_group_messages m JOIN public.fhs_chat_group_members u ON u.group_id = m.group_id WHERE m.attachment_id = p_file AND NOT m.recalled AND u.user_id = me.id)) THEN RAISE EXCEPTION 'Không tìm thấy tệp'; END IF;
  SELECT * INTO f FROM public.fhs_chat_files WHERE id = p_file;
  RETURN jsonb_build_object('name', f.name, 'mime', f.mime, 'data', f.data_base64);
END;
$$;

CREATE OR REPLACE FUNCTION public.fhs_chat_recall(p_token TEXT, p_kind TEXT, p_id BIGINT)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE me public.fhs_users; fid BIGINT;
BEGIN
  me := public._fhs_session_user(p_token);
  IF me.id IS NULL THEN RAISE EXCEPTION 'UNAUTHORIZED'; END IF;
  IF p_kind = 'direct' THEN
    UPDATE public.fhs_direct_messages SET recalled = true, body = '[Đã thu hồi]' WHERE id = p_id AND sender_id = me.id RETURNING attachment_id INTO fid;
    IF NOT FOUND THEN RAISE EXCEPTION 'Không thể thu hồi'; END IF;
  ELSIF p_kind = 'group' THEN
    UPDATE public.fhs_chat_group_messages SET recalled = true, body = '[Đã thu hồi]' WHERE id = p_id AND sender_id = me.id RETURNING attachment_id INTO fid;
    IF NOT FOUND THEN RAISE EXCEPTION 'Không thể thu hồi'; END IF;
  ELSE RAISE EXCEPTION 'Loại chat không hợp lệ'; END IF;
  IF fid IS NOT NULL THEN DELETE FROM public.fhs_chat_files WHERE id = fid; END IF;
  RETURN jsonb_build_object('ok', true);
END;
$$;

CREATE OR REPLACE FUNCTION public.fhs_group_dissolve(p_token TEXT, p_group BIGINT)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE me public.fhs_users;
BEGIN
  me := public._fhs_session_user(p_token);
  IF me.id IS NULL OR NOT EXISTS (SELECT 1 FROM public.fhs_chat_groups WHERE id = p_group AND created_by = me.id) THEN RAISE EXCEPTION 'Chỉ người tạo nhóm được giải tán'; END IF;
  DELETE FROM public.fhs_chat_files WHERE id IN (SELECT attachment_id FROM public.fhs_chat_group_messages WHERE group_id = p_group);
  DELETE FROM public.fhs_chat_groups WHERE id = p_group;
  RETURN jsonb_build_object('ok', true);
END;
$$;
REVOKE ALL ON FUNCTION public.fhs_chat_history(TEXT,TEXT,TEXT), public.fhs_chat_file_send(TEXT,TEXT,TEXT,TEXT,TEXT,TEXT,TEXT), public.fhs_chat_file_get(TEXT,BIGINT), public.fhs_chat_recall(TEXT,TEXT,BIGINT), public.fhs_group_dissolve(TEXT,BIGINT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.fhs_chat_history(TEXT,TEXT,TEXT), public.fhs_chat_file_send(TEXT,TEXT,TEXT,TEXT,TEXT,TEXT,TEXT), public.fhs_chat_file_get(TEXT,BIGINT), public.fhs_chat_recall(TEXT,TEXT,BIGINT), public.fhs_group_dissolve(TEXT,BIGINT) TO anon, authenticated;
NOTIFY pgrst, 'reload schema';

CREATE OR REPLACE FUNCTION public.fhs_group_sync(p_token TEXT, p_group BIGINT DEFAULT NULL)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE me public.fhs_users; groups_json JSONB; messages_json JSONB := '[]'::jsonb;
BEGIN
  me := public._fhs_session_user(p_token);
  IF me.id IS NULL THEN RAISE EXCEPTION 'UNAUTHORIZED'; END IF;
  SELECT coalesce(jsonb_agg(jsonb_build_object('id', g.id, 'name', g.name, 'taskId', g.task_id, 'createdBy', g.created_by,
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
