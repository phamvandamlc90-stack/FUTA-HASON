-- Run after the base FUTA schema. Work email is separate from login email.
ALTER TABLE public.fhs_users ADD COLUMN IF NOT EXISTS phone TEXT NOT NULL DEFAULT '';
ALTER TABLE public.fhs_users ADD COLUMN IF NOT EXISTS work_email TEXT NOT NULL DEFAULT '';
ALTER TABLE public.fhs_users ADD COLUMN IF NOT EXISTS bio TEXT NOT NULL DEFAULT '';
CREATE OR REPLACE FUNCTION public._fhs_user_json(u public.fhs_users)
RETURNS JSONB LANGUAGE sql IMMUTABLE AS $$
  SELECT jsonb_build_object('id', u.id, 'name', u.name, 'username', u.username, 'email', u.email,
    'phone', u.phone, 'workEmail', u.work_email, 'bio', u.bio, 'role', u.role, 'tier', u.tier,
    'isAdmin', u.is_admin, 'deptId', u.dept_id, 'initials', u.initials, 'color', u.color,
    'status', u.status, 'createdAt', u.created_at);
$$;
CREATE OR REPLACE FUNCTION public.fhs_own_profile_update(p_token TEXT, p_phone TEXT, p_work_email TEXT, p_bio TEXT)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE me public.fhs_users; ph TEXT := trim(coalesce(p_phone,'')); em TEXT := trim(coalesce(p_work_email,'')); intro TEXT := trim(coalesce(p_bio,''));
BEGIN
  me := public._fhs_session_user(p_token);
  IF me.id IS NULL THEN RAISE EXCEPTION 'UNAUTHORIZED'; END IF;
  IF char_length(ph) > 30 OR (ph <> '' AND ph !~ '^[+0-9 ()\.\-]+$') THEN RAISE EXCEPTION 'Số điện thoại không hợp lệ'; END IF;
  IF char_length(em) > 254 OR (em <> '' AND em !~* '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$') THEN RAISE EXCEPTION 'Email công việc không hợp lệ'; END IF;
  IF char_length(intro) > 280 THEN RAISE EXCEPTION 'Giới thiệu tối đa 280 ký tự'; END IF;
  UPDATE public.fhs_users SET phone = ph, work_email = em, bio = intro WHERE id = me.id;
  RETURN jsonb_build_object('ok', true);
END;
$$;
REVOKE ALL ON FUNCTION public.fhs_own_profile_update(TEXT,TEXT,TEXT,TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.fhs_own_profile_update(TEXT,TEXT,TEXT,TEXT) TO anon, authenticated;
NOTIFY pgrst, 'reload schema';
