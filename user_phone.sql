-- Run after the base FUTA schema.
ALTER TABLE public.fhs_users ADD COLUMN IF NOT EXISTS phone TEXT NOT NULL DEFAULT '';
CREATE OR REPLACE FUNCTION public._fhs_user_json(u public.fhs_users)
RETURNS JSONB LANGUAGE sql IMMUTABLE AS $$
  SELECT jsonb_build_object('id', u.id, 'name', u.name, 'username', u.username, 'email', u.email,
    'phone', u.phone, 'role', u.role, 'tier', u.tier, 'isAdmin', u.is_admin, 'deptId', u.dept_id,
    'initials', u.initials, 'color', u.color, 'status', u.status, 'createdAt', u.created_at);
$$;
CREATE OR REPLACE FUNCTION public.fhs_user_phone_set(p_token TEXT, p_user TEXT, p_phone TEXT)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE me public.fhs_users; phone_value TEXT := trim(coalesce(p_phone, ''));
BEGIN
  me := public._fhs_session_user(p_token);
  IF me.id IS NULL OR NOT (me.id = p_user OR me.tier = 1 OR me.is_admin) THEN RAISE EXCEPTION 'Không thể cập nhật hồ sơ'; END IF;
  IF char_length(phone_value) > 30 OR (phone_value <> '' AND phone_value !~ '^[+0-9 ()\.\-]+$') THEN RAISE EXCEPTION 'Số điện thoại không hợp lệ'; END IF;
  UPDATE public.fhs_users SET phone = phone_value WHERE id = p_user;
  IF NOT FOUND THEN RAISE EXCEPTION 'Không tìm thấy tài khoản'; END IF;
  RETURN jsonb_build_object('ok', true);
END;
$$;
REVOKE ALL ON FUNCTION public.fhs_user_phone_set(TEXT,TEXT,TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.fhs_user_phone_set(TEXT,TEXT,TEXT) TO anon, authenticated;
NOTIFY pgrst, 'reload schema';
