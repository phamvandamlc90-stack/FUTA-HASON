-- Run after group_chat.sql.
ALTER TABLE public.fhs_chat_groups ADD COLUMN IF NOT EXISTS avatar_photo TEXT NOT NULL DEFAULT '';
CREATE OR REPLACE FUNCTION public.fhs_group_photos(p_token TEXT)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE me public.fhs_users; result JSONB;
BEGIN
  me := public._fhs_session_user(p_token);
  IF me.id IS NULL THEN RAISE EXCEPTION 'UNAUTHORIZED'; END IF;
  SELECT coalesce(jsonb_object_agg(g.id::text, g.avatar_photo), '{}'::jsonb) INTO result
  FROM public.fhs_chat_groups g JOIN public.fhs_chat_group_members m ON m.group_id = g.id
  WHERE m.user_id = me.id;
  RETURN result;
END;
$$;
CREATE OR REPLACE FUNCTION public.fhs_group_photo_update(p_token TEXT, p_group BIGINT, p_photo TEXT)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE me public.fhs_users;
BEGIN
  me := public._fhs_session_user(p_token);
  IF me.id IS NULL OR NOT EXISTS (SELECT 1 FROM public.fhs_chat_group_members WHERE group_id = p_group AND user_id = me.id) THEN
    RAISE EXCEPTION 'Không thuộc nhóm';
  END IF;
  IF p_photo IS NULL OR char_length(p_photo) > 180000 OR
    (p_photo <> '' AND p_photo !~ '^data:image/jpeg;base64,[A-Za-z0-9+/=]+$') THEN
    RAISE EXCEPTION 'Ảnh không hợp lệ';
  END IF;
  UPDATE public.fhs_chat_groups SET avatar_photo = p_photo WHERE id = p_group;
  RETURN jsonb_build_object('ok', true);
END;
$$;
REVOKE ALL ON FUNCTION public.fhs_group_photos(TEXT), public.fhs_group_photo_update(TEXT,BIGINT,TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.fhs_group_photos(TEXT), public.fhs_group_photo_update(TEXT,BIGINT,TEXT) TO anon, authenticated;
NOTIFY pgrst, 'reload schema';
