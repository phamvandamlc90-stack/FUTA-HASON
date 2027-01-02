-- V42: Cập nhật thông tin dự án đã lưu.
CREATE OR REPLACE FUNCTION public.fhs_update_project(
  p_token TEXT, p_id TEXT, p_code TEXT, p_name TEXT, p_owner_id TEXT, p_target_date TEXT
)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_me public.fhs_users;
BEGIN
  v_me := public._fhs_session_user(p_token);
  IF v_me.id IS NULL OR NOT (v_me.tier = 1 OR v_me.is_admin) THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Không có quyền.');
  END IF;
  IF trim(coalesce(p_code,'')) = '' OR trim(coalesce(p_name,'')) = '' THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Vui lòng nhập mã và tên dự án.');
  END IF;
  UPDATE public.fhs_projects
  SET code = upper(trim(p_code)), name = trim(p_name), owner_id = coalesce(p_owner_id,''),
      target_date = coalesce(p_target_date,'')
  WHERE id = p_id;
  IF NOT FOUND THEN RETURN jsonb_build_object('ok', false, 'error', 'Không tìm thấy dự án.'); END IF;
  RETURN jsonb_build_object('ok', true);
END;
$$;
GRANT EXECUTE ON FUNCTION public.fhs_update_project(TEXT,TEXT,TEXT,TEXT,TEXT,TEXT) TO anon, authenticated;
NOTIFY pgrst, 'reload schema';
