-- Run after the existing FUTA schema. Existing notifications are assigned to their task recipients.
CREATE TABLE IF NOT EXISTS public.fhs_notification_recipients (
  notification_id TEXT NOT NULL REFERENCES public.fhs_notifications(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES public.fhs_users(id) ON DELETE CASCADE,
  read_at TIMESTAMPTZ,
  PRIMARY KEY (notification_id, user_id)
);
ALTER TABLE public.fhs_notification_recipients ENABLE ROW LEVEL SECURITY;

CREATE OR REPLACE FUNCTION public._fhs_notification_recipients(p_task TEXT)
RETURNS TABLE(user_id TEXT) LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT u.id FROM public.fhs_users u
  WHERE u.status = 'active' AND (
    u.tier = 1 OR u.is_admin OR EXISTS (
      SELECT 1 FROM public.fhs_tasks t WHERE t.id = p_task AND (
        u.id = t.assignee_id OR u.id = t.assigner_id OR u.id = t.reviewer_id
        OR t.collaborator_ids ? u.id OR (u.tier = 2 AND u.dept_id = t.dept_id)
      )
    )
  );
$$;

INSERT INTO public.fhs_notification_recipients(notification_id, user_id, read_at)
SELECT n.id, r.user_id, CASE WHEN n.read THEN n.time ELSE NULL END
FROM public.fhs_notifications n CROSS JOIN LATERAL public._fhs_notification_recipients(n.task_id) r
ON CONFLICT DO NOTHING;

CREATE OR REPLACE FUNCTION public.fhs_push_notification(p_token TEXT, p_notif JSONB)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE me public.fhs_users; nid TEXT; tid TEXT;
BEGIN
  me := public._fhs_session_user(p_token);
  IF me.id IS NULL THEN RETURN jsonb_build_object('ok', false, 'error', 'Chưa đăng nhập.'); END IF;
  nid := p_notif->>'id'; tid := nullif(p_notif->>'taskId', '');
  INSERT INTO public.fhs_notifications(id, type, title, message, task_id, time, read)
  VALUES (nid, coalesce(p_notif->>'type','assign'), coalesce(p_notif->>'title',''),
    coalesce(p_notif->>'message',''), tid, coalesce((p_notif->>'time')::timestamptz, now()), false);
  INSERT INTO public.fhs_notification_recipients(notification_id, user_id)
    SELECT nid, r.user_id FROM public._fhs_notification_recipients(tid) r;
  RETURN jsonb_build_object('ok', true);
END;
$$;

CREATE OR REPLACE FUNCTION public.fhs_mark_notifs_read(p_token TEXT, p_id TEXT DEFAULT NULL)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE me public.fhs_users;
BEGIN
  me := public._fhs_session_user(p_token);
  IF me.id IS NULL THEN RETURN jsonb_build_object('ok', false, 'error', 'Chưa đăng nhập.'); END IF;
  UPDATE public.fhs_notification_recipients SET read_at = coalesce(read_at, now())
    WHERE user_id = me.id AND (p_id IS NULL OR notification_id = p_id);
  RETURN jsonb_build_object('ok', true);
END;
$$;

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
    'time', n.time, 'read', n.read_at IS NOT NULL
  ) ORDER BY n.time DESC), '[]'::jsonb)
  INTO v_notifs FROM (
    SELECT n.*, r.read_at FROM public.fhs_notifications n
    JOIN public.fhs_notification_recipients r ON r.notification_id = n.id
    WHERE r.user_id = v_me.id ORDER BY n.time DESC LIMIT 60
  ) n;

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
REVOKE ALL ON FUNCTION public._fhs_notification_recipients(TEXT) FROM PUBLIC;
NOTIFY pgrst, 'reload schema';
