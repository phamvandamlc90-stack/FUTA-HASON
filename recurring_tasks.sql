-- Run after the FUTA schema and notification_recipients.sql.
CREATE EXTENSION IF NOT EXISTS pg_cron WITH SCHEMA pg_catalog;
CREATE TABLE IF NOT EXISTS public.fhs_recurring_tasks (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id TEXT NOT NULL REFERENCES public.fhs_users(id),
  payload JSONB NOT NULL,
  month_day INTEGER NOT NULL CHECK (month_day BETWEEN 1 AND 31),
  lead_days INTEGER NOT NULL CHECK (lead_days BETWEEN 0 AND 30),
  next_due DATE NOT NULL,
  active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS public.fhs_recurring_occurrences (
  recurring_id UUID NOT NULL REFERENCES public.fhs_recurring_tasks(id) ON DELETE CASCADE,
  due_date DATE NOT NULL,
  task_id TEXT NOT NULL UNIQUE,
  reminder_sent BOOLEAN NOT NULL DEFAULT false,
  PRIMARY KEY (recurring_id, due_date)
);
ALTER TABLE public.fhs_recurring_tasks ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.fhs_recurring_occurrences ENABLE ROW LEVEL SECURITY;

CREATE OR REPLACE FUNCTION public._fhs_next_month(p_date DATE, p_day INTEGER)
RETURNS DATE LANGUAGE sql IMMUTABLE AS $$
  SELECT n + (least(p_day, (n + interval '1 month - 1 day')::date - n + 1) - 1)
  FROM (SELECT (date_trunc('month', p_date) + interval '1 month')::date AS n) x;
$$;

CREATE OR REPLACE FUNCTION public._fhs_rec_create_task(p_id TEXT, p_payload JSONB, p_due DATE, p_start DATE)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  INSERT INTO public.fhs_tasks(id, title, description, dept_id, project_id, assigner_id, assignee_id,
    collaborator_ids, reviewer_id, start_date, due_date, priority, status, progress, deliverable, attachments, history)
  VALUES (p_id, p_payload->>'title', coalesce(p_payload->>'description',''), p_payload->>'deptId',
    coalesce(p_payload->>'projectId',''), p_payload->>'assignerId', p_payload->>'assigneeId',
    coalesce(p_payload->'collaboratorIds','[]'::jsonb), p_payload->>'reviewerId',
    to_char(p_start,'YYYY-MM-DD'), to_char(p_due,'YYYY-MM-DD'), coalesce(p_payload->>'priority','medium'),
    'pending_confirm', 0, coalesce(p_payload->>'deliverable',''), coalesce(p_payload->'attachments','[]'::jsonb),
    jsonb_build_array(jsonb_build_object('text','Hệ thống tạo công việc định kỳ', 'time',now())));
  INSERT INTO public.fhs_notifications(id,type,title,message,task_id)
    VALUES ('rec-assign-' || p_id,'assign','Giao việc định kỳ: ' || p_id, p_payload->>'title',p_id)
    ON CONFLICT DO NOTHING;
  INSERT INTO public.fhs_notification_recipients(notification_id,user_id)
    SELECT 'rec-assign-' || p_id, r.user_id FROM public._fhs_notification_recipients(p_id) r
    ON CONFLICT DO NOTHING;
END;
$$;

CREATE OR REPLACE FUNCTION public.fhs_recurring_create(p_token TEXT, p_task JSONB, p_lead INTEGER)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE me public.fhs_users; rid UUID := gen_random_uuid(); first_due DATE; first_start DATE; tid TEXT;
BEGIN
  me := public._fhs_session_user(p_token);
  IF me.id IS NULL THEN RAISE EXCEPTION 'UNAUTHORIZED'; END IF;
  first_due := (p_task->>'dueDate')::date; first_start := (p_task->>'startDate')::date;
  IF first_due IS NULL OR first_start IS NULL OR first_start > first_due OR
     first_due < (now() AT TIME ZONE 'Asia/Ho_Chi_Minh')::date OR p_lead NOT BETWEEN 0 AND 30 OR p_lead IS NULL OR
     char_length(trim(coalesce(p_task->>'title',''))) NOT BETWEEN 1 AND 500 THEN
    RAISE EXCEPTION 'Ngày hoặc thông tin công việc không hợp lệ';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.fhs_users WHERE id = p_task->>'assigneeId' AND status = 'active') THEN
    RAISE EXCEPTION 'Người phụ trách không hợp lệ';
  END IF;
  p_task := jsonb_set(p_task, '{assignerId}', to_jsonb(me.id));
  INSERT INTO public.fhs_recurring_tasks(id,owner_id,payload,month_day,lead_days,next_due)
    VALUES (rid,me.id,p_task,extract(day from first_due)::int,p_lead,
      public._fhs_next_month(first_due,extract(day from first_due)::int));
  tid := 'FHS-R-' || rid::text || '-' || to_char(first_due,'YYYYMMDD');
  PERFORM public._fhs_rec_create_task(tid,p_task,first_due,first_start);
  INSERT INTO public.fhs_recurring_occurrences(recurring_id,due_date,task_id) VALUES (rid,first_due,tid);
  RETURN jsonb_build_object('id',tid,'recurringId',rid);
END;
$$;

CREATE OR REPLACE FUNCTION public.fhs_recurring_list(p_token TEXT)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE me public.fhs_users; result JSONB;
BEGIN
  me := public._fhs_session_user(p_token);
  IF me.id IS NULL THEN RAISE EXCEPTION 'UNAUTHORIZED'; END IF;
  SELECT coalesce(jsonb_agg(jsonb_build_object('id',id,'title',payload->>'title','day',month_day,
    'lead',lead_days,'nextDue',next_due,'active',active) ORDER BY created_at DESC),'[]'::jsonb)
    INTO result FROM public.fhs_recurring_tasks WHERE owner_id = me.id;
  RETURN result;
END;
$$;
CREATE OR REPLACE FUNCTION public.fhs_recurring_toggle(p_token TEXT, p_id UUID, p_active BOOLEAN)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE me public.fhs_users; r public.fhs_recurring_tasks; today DATE := (now() AT TIME ZONE 'Asia/Ho_Chi_Minh')::date;
BEGIN
  me := public._fhs_session_user(p_token);
  SELECT * INTO r FROM public.fhs_recurring_tasks WHERE id = p_id AND owner_id = me.id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Không tìm thấy lịch'; END IF;
  IF p_active THEN
    WHILE r.next_due < today LOOP r.next_due := public._fhs_next_month(r.next_due,r.month_day); END LOOP;
  END IF;
  UPDATE public.fhs_recurring_tasks SET active = p_active, next_due = r.next_due WHERE id = p_id;
  RETURN jsonb_build_object('ok',true);
END;
$$;

CREATE OR REPLACE FUNCTION public.fhs_recurring_run()
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE r public.fhs_recurring_tasks; o record; today DATE := (now() AT TIME ZONE 'Asia/Ho_Chi_Minh')::date;
  tid TEXT; nid TEXT; cycles INTEGER;
BEGIN
  FOR r IN SELECT * FROM public.fhs_recurring_tasks WHERE active FOR UPDATE SKIP LOCKED LOOP
    cycles := 0;
    WHILE r.next_due - r.lead_days <= today AND cycles < 24 LOOP
      tid := 'FHS-R-' || r.id::text || '-' || to_char(r.next_due,'YYYYMMDD');
      IF NOT EXISTS (SELECT 1 FROM public.fhs_recurring_occurrences WHERE recurring_id = r.id AND due_date = r.next_due) THEN
        PERFORM public._fhs_rec_create_task(tid,r.payload,r.next_due,r.next_due-r.lead_days);
        INSERT INTO public.fhs_recurring_occurrences(recurring_id,due_date,task_id) VALUES (r.id,r.next_due,tid);
      END IF;
      r.next_due := public._fhs_next_month(r.next_due,r.month_day); cycles := cycles + 1;
    END LOOP;
    UPDATE public.fhs_recurring_tasks SET next_due = r.next_due WHERE id = r.id;
    FOR o IN SELECT occ.* FROM public.fhs_recurring_occurrences occ JOIN public.fhs_tasks t ON t.id = occ.task_id
      WHERE occ.recurring_id = r.id AND NOT occ.reminder_sent AND t.status <> 'completed'
        AND occ.due_date - r.lead_days <= today LOOP
      nid := 'rec-remind-' || o.task_id;
      INSERT INTO public.fhs_notifications(id,type,title,message,task_id)
        VALUES (nid,'overdue','Nhắc việc định kỳ: ' || o.task_id,
          (r.payload->>'title') || ' · Hạn ' || to_char(o.due_date,'DD/MM/YYYY'),o.task_id)
        ON CONFLICT DO NOTHING;
      INSERT INTO public.fhs_notification_recipients(notification_id,user_id)
        SELECT nid,x.user_id FROM public._fhs_notification_recipients(o.task_id) x ON CONFLICT DO NOTHING;
      UPDATE public.fhs_recurring_occurrences SET reminder_sent = true
        WHERE recurring_id = r.id AND due_date = o.due_date;
    END LOOP;
  END LOOP;
END;
$$;
REVOKE ALL ON FUNCTION public._fhs_rec_create_task(TEXT,JSONB,DATE,DATE), public._fhs_next_month(DATE,INTEGER),
  public.fhs_recurring_run(), public.fhs_recurring_create(TEXT,JSONB,INTEGER),
  public.fhs_recurring_list(TEXT), public.fhs_recurring_toggle(TEXT,UUID,BOOLEAN) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.fhs_recurring_create(TEXT,JSONB,INTEGER), public.fhs_recurring_list(TEXT),
  public.fhs_recurring_toggle(TEXT,UUID,BOOLEAN) TO anon, authenticated;
SELECT cron.schedule('futa-recurring-daily','5 17 * * *','SELECT public.fhs_recurring_run()');
NOTIFY pgrst, 'reload schema';
