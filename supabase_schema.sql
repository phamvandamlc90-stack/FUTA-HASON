-- ============================================================================
-- FUTA HÀ SƠN — Hệ thống Quản trị & Điều hành Công việc Tập trung
-- Supabase PostgreSQL Schema + Secure Bcrypt Auth RPC (1-click setup)
-- Chạy 1 lần duy nhất tại: Supabase Dashboard -> SQL Editor -> New query -> Run
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS pgcrypto WITH SCHEMA extensions;

-- 1. Bảng Phòng ban
CREATE TABLE IF NOT EXISTS public.fhs_departments (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  color TEXT NOT NULL DEFAULT '#f15a24',
  "desc" TEXT DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 2. Bảng Người dùng (KHÔNG cấp SELECT công khai để bảo mật password_hash)
CREATE TABLE IF NOT EXISTS public.fhs_users (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  username TEXT NOT NULL UNIQUE,
  email TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'Nhân viên thực hiện',
  tier INTEGER NOT NULL DEFAULT 3 CHECK (tier IN (1, 2, 3)),
  is_admin BOOLEAN NOT NULL DEFAULT false,
  dept_id TEXT NOT NULL DEFAULT 'VH',
  initials TEXT NOT NULL DEFAULT 'NV',
  color TEXT NOT NULL DEFAULT '#0284c7',
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'locked')),
  password_hash TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 3. Bảng Phiên đăng nhập (server-side session tokens)
CREATE TABLE IF NOT EXISTS public.fhs_sessions (
  token TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES public.fhs_users(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  expires_at TIMESTAMPTZ NOT NULL DEFAULT (now() + interval '30 days')
);

-- 4. Bảng Cấu hình chung
CREATE TABLE IF NOT EXISTS public.fhs_settings (
  key TEXT PRIMARY KEY,
  value JSONB NOT NULL DEFAULT '{}'::jsonb
);

-- 5. Bảng Dự án
CREATE TABLE IF NOT EXISTS public.fhs_projects (
  id TEXT PRIMARY KEY,
  code TEXT NOT NULL,
  name TEXT NOT NULL,
  owner_id TEXT DEFAULT '',
  color TEXT NOT NULL DEFAULT '#2563eb',
  target_date TEXT DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 6. Bảng Công việc
CREATE TABLE IF NOT EXISTS public.fhs_tasks (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  description TEXT DEFAULT '',
  dept_id TEXT NOT NULL,
  project_id TEXT DEFAULT '',
  assigner_id TEXT DEFAULT '',
  assignee_id TEXT DEFAULT '',
  collaborator_ids JSONB NOT NULL DEFAULT '[]'::jsonb,
  reviewer_id TEXT DEFAULT '',
  start_date TEXT NOT NULL,
  due_date TEXT NOT NULL,
  priority TEXT NOT NULL DEFAULT 'medium',
  status TEXT NOT NULL DEFAULT 'pending_confirm',
  progress INTEGER NOT NULL DEFAULT 0,
  deliverable TEXT DEFAULT '',
  attachments JSONB NOT NULL DEFAULT '[]'::jsonb,
  comments JSONB NOT NULL DEFAULT '[]'::jsonb,
  history JSONB NOT NULL DEFAULT '[]'::jsonb,
  completed_at TEXT,
  delay_cause TEXT DEFAULT '',
  delay_plan TEXT DEFAULT '',
  delay_handling_status TEXT DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 7. Bảng Thông báo
CREATE TABLE IF NOT EXISTS public.fhs_notifications (
  id TEXT PRIMARY KEY,
  type TEXT NOT NULL DEFAULT 'assign',
  title TEXT NOT NULL,
  message TEXT NOT NULL,
  task_id TEXT,
  time TIMESTAMPTZ NOT NULL DEFAULT now(),
  read BOOLEAN NOT NULL DEFAULT false
);

-- Bật Row Level Security trên tất cả bảng
ALTER TABLE public.fhs_departments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.fhs_users ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.fhs_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.fhs_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.fhs_projects ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.fhs_tasks ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.fhs_notifications ENABLE ROW LEVEL SECURITY;

-- Không tạo policy trực tiếp cho fhs_users / fhs_sessions (chỉ truy cập qua RPC bảo mật)
-- Dữ liệu nghiệp vụ khác cũng chỉ đọc/ghi qua RPC có kiểm tra session token!

-- Helper nội bộ: tạo chữ viết tắt avatar
CREATE OR REPLACE FUNCTION public._fhs_initials(p_name TEXT)
RETURNS TEXT LANGUAGE plpgsql IMMUTABLE AS $$
DECLARE
  v_parts TEXT[];
  v_len INTEGER;
BEGIN
  v_parts := regexp_split_to_array(trim(coalesce(p_name, '')), '\s+');
  v_len := array_length(v_parts, 1);
  IF v_len IS NULL OR v_len = 0 THEN RETURN 'NV'; END IF;
  IF v_len = 1 THEN RETURN upper(left(v_parts[1], 2)); END IF;
  RETURN upper(left(v_parts[v_len - 1], 1) || left(v_parts[v_len], 1));
END;
$$;

-- Helper nội bộ: kiểm tra session token hợp lệ
CREATE OR REPLACE FUNCTION public._fhs_session_user(p_token TEXT)
RETURNS public.fhs_users LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_user public.fhs_users;
BEGIN
  IF coalesce(p_token, '') = '' THEN RETURN NULL; END IF;
  SELECT u.* INTO v_user
  FROM public.fhs_sessions s
  JOIN public.fhs_users u ON u.id = s.user_id
  WHERE s.token = p_token
    AND s.expires_at > now()
    AND u.status = 'active';
  RETURN v_user;
END;
$$;

-- Helper nội bộ: chuẩn hóa user JSON (KHÔNG bao giờ trả password_hash)
CREATE OR REPLACE FUNCTION public._fhs_user_json(u public.fhs_users)
RETURNS JSONB LANGUAGE sql IMMUTABLE AS $$
  SELECT jsonb_build_object(
    'id', u.id,
    'name', u.name,
    'username', u.username,
    'email', u.email,
    'role', u.role,
    'tier', u.tier,
    'isAdmin', u.is_admin,
    'deptId', u.dept_id,
    'initials', u.initials,
    'color', u.color,
    'status', u.status,
    'createdAt', u.created_at
  );
$$;

-- 1. RPC công khai: lấy cấu hình đăng ký & phòng ban cho màn hình Login
CREATE OR REPLACE FUNCTION public.fhs_public_info()
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_allow BOOLEAN := true;
  v_depts JSONB;
BEGIN
  SELECT coalesce((value->>'allowSelfRegister')::boolean, true)
  INTO v_allow
  FROM public.fhs_settings WHERE key = 'app';

  SELECT coalesce(jsonb_agg(jsonb_build_object(
    'id', d.id, 'name', d.name, 'color', d.color, 'desc', d."desc"
  ) ORDER BY d.created_at, d.id), '[]'::jsonb)
  INTO v_depts
  FROM public.fhs_departments d;

  RETURN jsonb_build_object(
    'allowSelfRegister', coalesce(v_allow, true),
    'departments', v_depts
  );
END;
$$;

-- 2. RPC Đăng nhập (so khớp bcrypt)
CREATE OR REPLACE FUNCTION public.fhs_login(p_username TEXT, p_password TEXT)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, extensions AS $$
DECLARE
  v_uname TEXT := lower(trim(coalesce(p_username, '')));
  v_user public.fhs_users;
  v_token TEXT;
BEGIN
  IF v_uname = '' OR coalesce(p_password, '') = '' THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Vui lòng nhập đầy đủ tên đăng nhập/email và mật khẩu.');
  END IF;

  SELECT * INTO v_user
  FROM public.fhs_users
  WHERE lower(username) = v_uname OR lower(email) = v_uname
  LIMIT 1;

  IF v_user.id IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Tài khoản không tồn tại trong hệ thống.');
  END IF;

  IF v_user.status = 'locked' THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Tài khoản đã bị khóa. Vui lòng liên hệ Ban quản trị.');
  END IF;

  IF v_user.password_hash <> extensions.crypt(p_password, v_user.password_hash) THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Mật khẩu không chính xác.');
  END IF;

  v_token := encode(extensions.gen_random_bytes(24), 'hex');
  INSERT INTO public.fhs_sessions (token, user_id) VALUES (v_token, v_user.id);

  RETURN jsonb_build_object(
    'ok', true,
    'token', v_token,
    'user', public._fhs_user_json(v_user)
  );
END;
$$;

-- 3. RPC Tự đăng ký (mặc định Cấp 3 — Nhân viên)
CREATE OR REPLACE FUNCTION public.fhs_register(
  p_name TEXT, p_username TEXT, p_password TEXT, p_dept_id TEXT, p_role TEXT
)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, extensions AS $$
DECLARE
  v_allow BOOLEAN := true;
  v_uname TEXT := lower(trim(coalesce(p_username, '')));
  v_name TEXT := trim(coalesce(p_name, ''));
  v_id TEXT;
  v_token TEXT;
  v_user public.fhs_users;
  v_colors TEXT[] := ARRAY['#f15a24','#0284c7','#7c3aed','#059669','#b45309','#db2777','#2563eb','#0d9488'];
  v_count INTEGER;
BEGIN
  SELECT coalesce((value->>'allowSelfRegister')::boolean, true)
  INTO v_allow FROM public.fhs_settings WHERE key = 'app';

  IF NOT coalesce(v_allow, true) THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Quản trị viên đã tắt tính năng tự đăng ký. Vui lòng liên hệ quản lý để cấp tài khoản.');
  END IF;

  IF v_name = '' THEN RETURN jsonb_build_object('ok', false, 'error', 'Vui lòng nhập họ và tên.'); END IF;
  IF length(v_uname) < 3 OR v_uname ~ '\s' THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Tên đăng nhập tối thiểu 3 ký tự và không chứa khoảng trắng.');
  END IF;
  IF length(coalesce(p_password, '')) < 6 THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Mật khẩu phải có tối thiểu 6 ký tự.');
  END IF;
  IF EXISTS (SELECT 1 FROM public.fhs_users WHERE lower(username) = v_uname OR lower(email) = v_uname) THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Tên đăng nhập / email này đã tồn tại.');
  END IF;

  SELECT count(*) INTO v_count FROM public.fhs_users;
  v_id := 'u_' || extract(epoch from now())::bigint || '_' || floor(random()*1000)::int;

  INSERT INTO public.fhs_users (id, name, username, email, role, tier, is_admin, dept_id, initials, color, status, password_hash)
  VALUES (
    v_id,
    v_name,
    v_uname,
    CASE WHEN position('@' in v_uname) > 0 THEN v_uname ELSE v_uname || '@futahason.vn' END,
    coalesce(nullif(trim(p_role), ''), 'Nhân viên thực hiện'),
    3,
    false,
    coalesce(nullif(trim(p_dept_id), ''), 'VH'),
    public._fhs_initials(v_name),
    v_colors[(v_count % array_length(v_colors, 1)) + 1],
    'active',
    extensions.crypt(p_password, extensions.gen_salt('bf'))
  )
  RETURNING * INTO v_user;

  v_token := encode(extensions.gen_random_bytes(24), 'hex');
  INSERT INTO public.fhs_sessions (token, user_id) VALUES (v_token, v_user.id);

  RETURN jsonb_build_object('ok', true, 'token', v_token, 'user', public._fhs_user_json(v_user));
END;
$$;

-- 4. RPC Đăng xuất
CREATE OR REPLACE FUNCTION public.fhs_logout(p_token TEXT)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  DELETE FROM public.fhs_sessions WHERE token = p_token;
  RETURN jsonb_build_object('ok', true);
END;
$$;

-- 5. RPC Tải toàn bộ dữ liệu làm việc (yêu cầu đăng nhập hợp lệ)
CREATE OR REPLACE FUNCTION public.fhs_bootstrap(p_token TEXT)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_me public.fhs_users;
  v_allow BOOLEAN := true;
  v_depts JSONB;
  v_users JSONB;
  v_projects JSONB;
  v_tasks JSONB;
  v_notifs JSONB;
BEGIN
  v_me := public._fhs_session_user(p_token);
  IF v_me.id IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'error', 'UNAUTHORIZED');
  END IF;

  SELECT coalesce((value->>'allowSelfRegister')::boolean, true)
  INTO v_allow FROM public.fhs_settings WHERE key = 'app';

  SELECT coalesce(jsonb_agg(jsonb_build_object(
    'id', d.id, 'name', d.name, 'color', d.color, 'desc', d."desc"
  ) ORDER BY d.created_at, d.id), '[]'::jsonb) INTO v_depts FROM public.fhs_departments d;

  SELECT coalesce(jsonb_agg(public._fhs_user_json(u) ORDER BY u.tier, u.created_at), '[]'::jsonb)
  INTO v_users FROM public.fhs_users u;

  SELECT coalesce(jsonb_agg(jsonb_build_object(
    'id', p.id, 'code', p.code, 'name', p.name, 'ownerId', p.owner_id,
    'color', p.color, 'targetDate', p.target_date
  ) ORDER BY p.created_at DESC), '[]'::jsonb) INTO v_projects FROM public.fhs_projects p;

  SELECT coalesce(jsonb_agg(jsonb_build_object(
    'id', t.id, 'title', t.title, 'description', t.description,
    'deptId', t.dept_id, 'projectId', t.project_id,
    'assignerId', t.assigner_id, 'assigneeId', t.assignee_id,
    'collaboratorIds', t.collaborator_ids, 'reviewerId', t.reviewer_id,
    'startDate', t.start_date, 'dueDate', t.due_date,
    'priority', t.priority, 'status', t.status, 'progress', t.progress,
    'deliverable', t.deliverable, 'attachments', t.attachments,
    'comments', t.comments, 'history', t.history,
    'completedAt', t.completed_at, 'delayCause', t.delay_cause,
    'delayPlan', t.delay_plan, 'delayHandlingStatus', t.delay_handling_status
  ) ORDER BY t.created_at DESC), '[]'::jsonb) INTO v_tasks FROM public.fhs_tasks t;

  SELECT coalesce(jsonb_agg(jsonb_build_object(
    'id', n.id, 'type', n.type, 'title', n.title,
    'message', n.message, 'taskId', n.task_id,
    'time', n.time, 'read', n.read
  ) ORDER BY n.time DESC), '[]'::jsonb)
  INTO v_notifs FROM (SELECT * FROM public.fhs_notifications ORDER BY time DESC LIMIT 60) n;

  RETURN jsonb_build_object(
    'ok', true,
    'currentUser', public._fhs_user_json(v_me),
    'allowSelfRegister', coalesce(v_allow, true),
    'departments', v_depts,
    'users', v_users,
    'projects', v_projects,
    'tasks', v_tasks,
    'notifications', v_notifs
  );
END;
$$;

-- 6. Admin tạo tài khoản cho nhân viên
CREATE OR REPLACE FUNCTION public.fhs_admin_create_user(
  p_token TEXT, p_name TEXT, p_username TEXT, p_password TEXT,
  p_role TEXT, p_tier INTEGER, p_dept_id TEXT
)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, extensions AS $$
DECLARE
  v_me public.fhs_users;
  v_uname TEXT := lower(trim(coalesce(p_username, '')));
  v_name TEXT := trim(coalesce(p_name, ''));
  v_id TEXT;
  v_user public.fhs_users;
  v_colors TEXT[] := ARRAY['#f15a24','#0284c7','#7c3aed','#059669','#b45309','#db2777','#2563eb','#0d9488'];
  v_count INTEGER;
BEGIN
  v_me := public._fhs_session_user(p_token);
  IF v_me.id IS NULL OR NOT (v_me.tier = 1 OR v_me.is_admin) THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Chỉ quản trị viên mới có quyền tạo tài khoản.');
  END IF;
  IF v_name = '' OR length(v_uname) < 3 OR v_uname ~ '\s' THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Họ tên hoặc tên đăng nhập không hợp lệ.');
  END IF;
  IF length(coalesce(p_password, '')) < 6 THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Mật khẩu phải tối thiểu 6 ký tự.');
  END IF;
  IF EXISTS (SELECT 1 FROM public.fhs_users WHERE lower(username) = v_uname OR lower(email) = v_uname) THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Tên đăng nhập / email đã tồn tại.');
  END IF;

  SELECT count(*) INTO v_count FROM public.fhs_users;
  v_id := 'u_' || extract(epoch from now())::bigint || '_' || floor(random()*1000)::int;

  INSERT INTO public.fhs_users (id, name, username, email, role, tier, is_admin, dept_id, initials, color, status, password_hash)
  VALUES (
    v_id, v_name, v_uname,
    CASE WHEN position('@' in v_uname) > 0 THEN v_uname ELSE v_uname || '@futahason.vn' END,
    coalesce(nullif(trim(p_role), ''), CASE WHEN p_tier=1 THEN 'Ban lãnh đạo' WHEN p_tier=2 THEN 'Trưởng bộ phận' ELSE 'Nhân viên thực hiện' END),
    CASE WHEN p_tier IN (1,2,3) THEN p_tier ELSE 3 END,
    (p_tier = 1),
    coalesce(nullif(trim(p_dept_id), ''), CASE WHEN p_tier=1 THEN 'BLD' ELSE 'VH' END),
    public._fhs_initials(v_name),
    v_colors[(v_count % array_length(v_colors, 1)) + 1],
    'active',
    extensions.crypt(p_password, extensions.gen_salt('bf'))
  )
  RETURNING * INTO v_user;

  RETURN jsonb_build_object('ok', true, 'user', public._fhs_user_json(v_user));
END;
$$;

-- 7. Admin cập nhật tài khoản
CREATE OR REPLACE FUNCTION public.fhs_admin_update_user(
  p_token TEXT, p_user_id TEXT, p_name TEXT, p_role TEXT,
  p_tier INTEGER, p_dept_id TEXT, p_status TEXT
)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_me public.fhs_users;
  v_user public.fhs_users;
BEGIN
  v_me := public._fhs_session_user(p_token);
  IF v_me.id IS NULL OR NOT (v_me.tier = 1 OR v_me.is_admin) THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Không có quyền thực hiện.');
  END IF;
  UPDATE public.fhs_users
  SET
    name = coalesce(nullif(trim(p_name), ''), name),
    initials = public._fhs_initials(coalesce(nullif(trim(p_name), ''), name)),
    role = coalesce(nullif(trim(p_role), ''), role),
    tier = CASE WHEN p_tier IN (1,2,3) THEN p_tier ELSE tier END,
    is_admin = CASE WHEN p_tier IN (1,2,3) THEN (p_tier = 1) ELSE is_admin END,
    dept_id = coalesce(nullif(trim(p_dept_id), ''), dept_id),
    status = CASE WHEN p_status IN ('active','locked') THEN p_status ELSE status END
  WHERE id = p_user_id
  RETURNING * INTO v_user;

  IF v_user.id IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Không tìm thấy tài khoản.');
  END IF;
  RETURN jsonb_build_object('ok', true, 'user', public._fhs_user_json(v_user));
END;
$$;

-- 8. Đổi mật khẩu cá nhân
CREATE OR REPLACE FUNCTION public.fhs_change_password(
  p_token TEXT, p_current_password TEXT, p_new_password TEXT
)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, extensions AS $$
DECLARE
  v_me public.fhs_users;
BEGIN
  v_me := public._fhs_session_user(p_token);
  IF v_me.id IS NULL THEN RETURN jsonb_build_object('ok', false, 'error', 'Chưa đăng nhập.'); END IF;
  IF v_me.password_hash <> extensions.crypt(coalesce(p_current_password,''), v_me.password_hash) THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Mật khẩu hiện tại không đúng.');
  END IF;
  IF length(coalesce(p_new_password, '')) < 6 THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Mật khẩu mới tối thiểu 6 ký tự.');
  END IF;
  UPDATE public.fhs_users
  SET password_hash = extensions.crypt(p_new_password, extensions.gen_salt('bf'))
  WHERE id = v_me.id;
  RETURN jsonb_build_object('ok', true);
END;
$$;

-- 9. Admin đặt lại mật khẩu
CREATE OR REPLACE FUNCTION public.fhs_admin_reset_password(
  p_token TEXT, p_user_id TEXT, p_new_password TEXT
)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, extensions AS $$
DECLARE
  v_me public.fhs_users;
BEGIN
  v_me := public._fhs_session_user(p_token);
  IF v_me.id IS NULL OR NOT (v_me.tier = 1 OR v_me.is_admin) THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Không có quyền đặt lại mật khẩu.');
  END IF;
  IF length(coalesce(p_new_password, '')) < 6 THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Mật khẩu mới tối thiểu 6 ký tự.');
  END IF;
  UPDATE public.fhs_users
  SET password_hash = extensions.crypt(p_new_password, extensions.gen_salt('bf'))
  WHERE id = p_user_id;
  RETURN jsonb_build_object('ok', true);
END;
$$;

-- 10. Admin xóa tài khoản
CREATE OR REPLACE FUNCTION public.fhs_admin_delete_user(p_token TEXT, p_user_id TEXT)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_me public.fhs_users;
BEGIN
  v_me := public._fhs_session_user(p_token);
  IF v_me.id IS NULL OR NOT (v_me.tier = 1 OR v_me.is_admin) THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Không có quyền xóa tài khoản.');
  END IF;
  IF p_user_id = v_me.id THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Không thể tự xóa tài khoản đang đăng nhập.');
  END IF;
  DELETE FROM public.fhs_users WHERE id = p_user_id;
  RETURN jsonb_build_object('ok', true);
END;
$$;

-- 11. Admin cập nhật cấu hình tự đăng ký
CREATE OR REPLACE FUNCTION public.fhs_set_self_register(p_token TEXT, p_allow BOOLEAN)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_me public.fhs_users;
BEGIN
  v_me := public._fhs_session_user(p_token);
  IF v_me.id IS NULL OR NOT (v_me.tier = 1 OR v_me.is_admin) THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Không có quyền.');
  END IF;
  INSERT INTO public.fhs_settings (key, value)
  VALUES ('app', jsonb_build_object('allowSelfRegister', p_allow))
  ON CONFLICT (key) DO UPDATE SET value = jsonb_build_object('allowSelfRegister', p_allow);
  RETURN jsonb_build_object('ok', true);
END;
$$;

-- 12. RPC Thêm / xóa phòng ban
CREATE OR REPLACE FUNCTION public.fhs_add_department(
  p_token TEXT, p_id TEXT, p_name TEXT, p_color TEXT, p_desc TEXT
)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_me public.fhs_users;
  v_id TEXT := upper(regexp_replace(trim(coalesce(p_id,'')), '[^A-Za-z0-9_-]', '', 'g'));
BEGIN
  v_me := public._fhs_session_user(p_token);
  IF v_me.id IS NULL OR NOT (v_me.tier = 1 OR v_me.is_admin) THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Không có quyền.');
  END IF;
  IF v_id = '' OR trim(coalesce(p_name,'')) = '' THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Vui lòng nhập mã và tên phòng ban.');
  END IF;
  INSERT INTO public.fhs_departments (id, name, color, "desc")
  VALUES (v_id, trim(p_name), coalesce(nullif(p_color,''), '#f15a24'), coalesce(p_desc,''))
  ON CONFLICT (id) DO UPDATE SET name = EXCLUDED.name, "desc" = EXCLUDED."desc";
  RETURN jsonb_build_object('ok', true);
END;
$$;

CREATE OR REPLACE FUNCTION public.fhs_delete_department(p_token TEXT, p_id TEXT)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_me public.fhs_users;
BEGIN
  v_me := public._fhs_session_user(p_token);
  IF v_me.id IS NULL OR NOT (v_me.tier = 1 OR v_me.is_admin) THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Không có quyền.');
  END IF;
  IF EXISTS (SELECT 1 FROM public.fhs_users WHERE dept_id = p_id) THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Phòng ban đang có nhân sự.');
  END IF;
  IF EXISTS (SELECT 1 FROM public.fhs_tasks WHERE dept_id = p_id) THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Phòng ban đang có công việc.');
  END IF;
  DELETE FROM public.fhs_departments WHERE id = p_id;
  RETURN jsonb_build_object('ok', true);
END;
$$;

-- 13. RPC Thêm / xóa dự án
CREATE OR REPLACE FUNCTION public.fhs_add_project(
  p_token TEXT, p_id TEXT, p_code TEXT, p_name TEXT, p_owner_id TEXT, p_color TEXT, p_target_date TEXT
)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_me public.fhs_users;
BEGIN
  v_me := public._fhs_session_user(p_token);
  IF v_me.id IS NULL THEN RETURN jsonb_build_object('ok', false, 'error', 'Chưa đăng nhập.'); END IF;
  INSERT INTO public.fhs_projects (id, code, name, owner_id, color, target_date)
  VALUES (p_id, upper(trim(p_code)), trim(p_name), coalesce(p_owner_id, v_me.id), coalesce(nullif(p_color,''), '#2563eb'), coalesce(p_target_date,''));
  RETURN jsonb_build_object('ok', true);
END;
$$;

CREATE OR REPLACE FUNCTION public.fhs_delete_project(p_token TEXT, p_id TEXT)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_me public.fhs_users;
BEGIN
  v_me := public._fhs_session_user(p_token);
  IF v_me.id IS NULL OR NOT (v_me.tier = 1 OR v_me.is_admin) THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Không có quyền.');
  END IF;
  DELETE FROM public.fhs_projects WHERE id = p_id;
  UPDATE public.fhs_tasks SET project_id = '' WHERE project_id = p_id;
  RETURN jsonb_build_object('ok', true);
END;
$$;

-- 14. RPC Upsert / Delete Task
CREATE OR REPLACE FUNCTION public.fhs_upsert_task(p_token TEXT, p_task JSONB)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_me public.fhs_users;
BEGIN
  v_me := public._fhs_session_user(p_token);
  IF v_me.id IS NULL THEN RETURN jsonb_build_object('ok', false, 'error', 'Chưa đăng nhập.'); END IF;

  INSERT INTO public.fhs_tasks (
    id, title, description, dept_id, project_id, assigner_id, assignee_id,
    collaborator_ids, reviewer_id, start_date, due_date, priority, status,
    progress, deliverable, attachments, comments, history, completed_at,
    delay_cause, delay_plan, delay_handling_status, updated_at
  ) VALUES (
    p_task->>'id',
    p_task->>'title',
    coalesce(p_task->>'description', ''),
    coalesce(p_task->>'deptId', 'VH'),
    coalesce(p_task->>'projectId', ''),
    coalesce(p_task->>'assignerId', v_me.id),
    coalesce(p_task->>'assigneeId', v_me.id),
    coalesce(p_task->'collaboratorIds', '[]'::jsonb),
    coalesce(p_task->>'reviewerId', v_me.id),
    coalesce(p_task->>'startDate', to_char(now(), 'YYYY-MM-DD')),
    coalesce(p_task->>'dueDate', to_char(now() + interval '7 days', 'YYYY-MM-DD')),
    coalesce(p_task->>'priority', 'medium'),
    coalesce(p_task->>'status', 'pending_confirm'),
    coalesce((p_task->>'progress')::int, 0),
    coalesce(p_task->>'deliverable', ''),
    coalesce(p_task->'attachments', '[]'::jsonb),
    coalesce(p_task->'comments', '[]'::jsonb),
    coalesce(p_task->'history', '[]'::jsonb),
    NULLIF(p_task->>'completedAt', ''),
    coalesce(p_task->>'delayCause', ''),
    coalesce(p_task->>'delayPlan', ''),
    coalesce(p_task->>'delayHandlingStatus', ''),
    now()
  )
  ON CONFLICT (id) DO UPDATE SET
    title = EXCLUDED.title,
    description = EXCLUDED.description,
    dept_id = EXCLUDED.dept_id,
    project_id = EXCLUDED.project_id,
    assignee_id = EXCLUDED.assignee_id,
    collaborator_ids = EXCLUDED.collaborator_ids,
    reviewer_id = EXCLUDED.reviewer_id,
    start_date = EXCLUDED.start_date,
    due_date = EXCLUDED.due_date,
    priority = EXCLUDED.priority,
    status = EXCLUDED.status,
    progress = EXCLUDED.progress,
    deliverable = EXCLUDED.deliverable,
    attachments = EXCLUDED.attachments,
    comments = EXCLUDED.comments,
    history = EXCLUDED.history,
    completed_at = EXCLUDED.completed_at,
    delay_cause = EXCLUDED.delay_cause,
    delay_plan = EXCLUDED.delay_plan,
    delay_handling_status = EXCLUDED.delay_handling_status,
    updated_at = now();

  RETURN jsonb_build_object('ok', true);
END;
$$;

CREATE OR REPLACE FUNCTION public.fhs_delete_task(p_token TEXT, p_id TEXT)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_me public.fhs_users;
BEGIN
  v_me := public._fhs_session_user(p_token);
  IF v_me.id IS NULL THEN RETURN jsonb_build_object('ok', false, 'error', 'Chưa đăng nhập.'); END IF;
  DELETE FROM public.fhs_tasks WHERE id = p_id;
  RETURN jsonb_build_object('ok', true);
END;
$$;

-- 15. RPC Thông báo
CREATE OR REPLACE FUNCTION public.fhs_push_notification(p_token TEXT, p_notif JSONB)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_me public.fhs_users;
BEGIN
  v_me := public._fhs_session_user(p_token);
  IF v_me.id IS NULL THEN RETURN jsonb_build_object('ok', false, 'error', 'Chưa đăng nhập.'); END IF;
  INSERT INTO public.fhs_notifications (id, type, title, message, task_id, time, read)
  VALUES (
    p_notif->>'id',
    coalesce(p_notif->>'type', 'assign'),
    coalesce(p_notif->>'title', ''),
    coalesce(p_notif->>'message', ''),
    NULLIF(p_notif->>'taskId', ''),
    coalesce((p_notif->>'time')::timestamptz, now()),
    false
  );
  RETURN jsonb_build_object('ok', true);
END;
$$;

CREATE OR REPLACE FUNCTION public.fhs_mark_notifs_read(p_token TEXT, p_id TEXT DEFAULT NULL)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_me public.fhs_users;
BEGIN
  v_me := public._fhs_session_user(p_token);
  IF v_me.id IS NULL THEN RETURN jsonb_build_object('ok', false, 'error', 'Chưa đăng nhập.'); END IF;
  IF p_id IS NULL THEN
    UPDATE public.fhs_notifications SET read = true;
  ELSE
    UPDATE public.fhs_notifications SET read = true WHERE id = p_id;
  END IF;
  RETURN jsonb_build_object('ok', true);
END;
$$;

CREATE OR REPLACE FUNCTION public.fhs_clear_work_data(p_token TEXT)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_me public.fhs_users;
BEGIN
  v_me := public._fhs_session_user(p_token);
  IF v_me.id IS NULL OR NOT (v_me.tier = 1 OR v_me.is_admin) THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Không có quyền.');
  END IF;
  DELETE FROM public.fhs_tasks;
  DELETE FROM public.fhs_projects;
  DELETE FROM public.fhs_notifications;
  RETURN jsonb_build_object('ok', true);
END;
$$;

-- ============================================================================
-- Seed tối thiểu: Cấu hình + 9 phòng ban FUTA Hà Sơn + 1 tài khoản admin mặc định
-- (KHÔNG có bất kỳ dữ liệu công việc / dự án / nhân sự mẫu nào)
-- ============================================================================
INSERT INTO public.fhs_settings (key, value)
VALUES ('app', '{"allowSelfRegister": true}'::jsonb)
ON CONFLICT (key) DO NOTHING;

INSERT INTO public.fhs_departments (id, name, color, "desc") VALUES
  ('KD', 'Kinh doanh', '#f15a24', 'Phát triển đại lý, hợp đồng vận chuyển, doanh thu tuyến'),
  ('VH', 'Vận hành', '#0284c7', 'Quản lý khai thác tuyến, bến bãi, chất lượng chuyến xe'),
  ('DD', 'Điều độ', '#7c3aed', 'Điều phối xe, lái xe, lịch chạy xe'),
  ('KT', 'Kỹ thuật', '#475569', 'Bảo dưỡng, sửa chữa đội xe & thiết bị giám sát'),
  ('NS', 'Nhân sự', '#059669', 'Tuyển dụng, đào tạo, đánh giá KPI'),
  ('KTN', 'Kế toán', '#b45309', 'Tài chính, đối soát doanh thu, công nợ & chi phí'),
  ('MKT', 'Marketing', '#db2777', 'Truyền thông thương hiệu, khuyến mãi, kênh bán vé số'),
  ('CNTT', 'Công nghệ thông tin', '#2563eb', 'Hệ thống phần mềm, hạ tầng mạng, bảo mật & chuyển đổi số'),
  ('CSKH', 'Chăm sóc khách hàng', '#0d9488', 'Tổng đài, xử lý khiếu nại, khảo sát hài lòng hành khách')
ON CONFLICT (id) DO NOTHING;

INSERT INTO public.fhs_users (id, name, username, email, role, tier, is_admin, dept_id, initials, color, status, password_hash)
VALUES (
  'u_admin',
  'Quản trị viên FUTA Hà Sơn',
  'admin',
  'admin@futahason.vn',
  'Ban lãnh đạo / Quản trị hệ thống',
  1,
  true,
  'BLD',
  'QT',
  '#f15a24',
  'active',
  extensions.crypt('admin123', extensions.gen_salt('bf'))
)
ON CONFLICT (id) DO NOTHING;

-- Cấp quyền gọi RPC cho role anon
GRANT USAGE ON SCHEMA public TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.fhs_public_info() TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.fhs_login(TEXT, TEXT) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.fhs_register(TEXT, TEXT, TEXT, TEXT, TEXT) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.fhs_logout(TEXT) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.fhs_bootstrap(TEXT) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.fhs_admin_create_user(TEXT, TEXT, TEXT, TEXT, TEXT, INTEGER, TEXT) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.fhs_admin_update_user(TEXT, TEXT, TEXT, TEXT, INTEGER, TEXT, TEXT) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.fhs_change_password(TEXT, TEXT, TEXT) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.fhs_admin_reset_password(TEXT, TEXT, TEXT) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.fhs_admin_delete_user(TEXT, TEXT) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.fhs_set_self_register(TEXT, BOOLEAN) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.fhs_add_department(TEXT, TEXT, TEXT, TEXT, TEXT) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.fhs_delete_department(TEXT, TEXT) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.fhs_add_project(TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.fhs_delete_project(TEXT, TEXT) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.fhs_upsert_task(TEXT, JSONB) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.fhs_delete_task(TEXT, TEXT) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.fhs_push_notification(TEXT, JSONB) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.fhs_mark_notifs_read(TEXT, TEXT) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.fhs_clear_work_data(TEXT) TO anon, authenticated;
