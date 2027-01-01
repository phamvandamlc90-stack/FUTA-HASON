-- Run after personal_profile.sql.
ALTER TABLE public.fhs_users ADD COLUMN IF NOT EXISTS avatar_photo TEXT NOT NULL DEFAULT '';

CREATE OR REPLACE FUNCTION public._fhs_user_json(u public.fhs_users)
RETURNS JSONB LANGUAGE sql IMMUTABLE AS $$
  SELECT jsonb_build_object('id', u.id, 'name', u.name, 'username', u.username, 'email', u.email,
    'phone', u.phone, 'workEmail', u.work_email, 'bio', u.bio, 'avatarUrl', u.avatar_photo,
    'role', u.role, 'tier', u.tier, 'isAdmin', u.is_admin, 'deptId', u.dept_id,
    'initials', u.initials, 'color', u.color, 'status', u.status, 'createdAt', u.created_at);
$$;

CREATE OR REPLACE FUNCTION public.fhs_own_profile_photo_update(
  p_token TEXT, p_phone TEXT, p_work_email TEXT, p_bio TEXT, p_photo TEXT)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE me public.fhs_users;
BEGIN
  me := public._fhs_session_user(p_token);
  IF me.id IS NULL THEN RAISE EXCEPTION 'UNAUTHORIZED'; END IF;
  IF p_photo IS NULL OR char_length(p_photo) > 180000 OR
     (p_photo <> '' AND p_photo !~ '^data:image/jpeg;base64,[A-Za-z0-9+/=]+$') THEN
    RAISE EXCEPTION 'Anh dai dien khong hop le';
  END IF;
  PERFORM public.fhs_own_profile_update(p_token, p_phone, p_work_email, p_bio);
  UPDATE public.fhs_users SET avatar_photo = p_photo WHERE id = me.id;
  RETURN jsonb_build_object('ok', true);
END;
$$;
REVOKE ALL ON FUNCTION public.fhs_own_profile_photo_update(TEXT,TEXT,TEXT,TEXT,TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.fhs_own_profile_photo_update(TEXT,TEXT,TEXT,TEXT,TEXT) TO anon, authenticated;
NOTIFY pgrst, 'reload schema';
