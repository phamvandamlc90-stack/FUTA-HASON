-- Run after group_chat.sql.
CREATE OR REPLACE FUNCTION public.fhs_group_rename(p_token TEXT, p_group BIGINT, p_name TEXT)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE me public.fhs_users;
BEGIN
  me := public._fhs_session_user(p_token);
  IF me.id IS NULL OR NOT EXISTS (SELECT 1 FROM public.fhs_chat_groups WHERE id = p_group AND created_by = me.id) THEN
    RAISE EXCEPTION 'Chỉ người tạo nhóm được đổi tên';
  END IF;
  IF char_length(trim(coalesce(p_name, ''))) NOT BETWEEN 1 AND 120 THEN RAISE EXCEPTION 'Tên nhóm phải có từ 1 đến 120 ký tự'; END IF;
  UPDATE public.fhs_chat_groups SET name = trim(p_name) WHERE id = p_group;
  RETURN jsonb_build_object('ok', true);
END;
$$;
REVOKE ALL ON FUNCTION public.fhs_group_rename(TEXT,BIGINT,TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.fhs_group_rename(TEXT,BIGINT,TEXT) TO anon, authenticated;
NOTIFY pgrst, 'reload schema';
