(function () {
  const SESSION_KEY = "fhs_cloud_session_token_v1";
  const LEGACY_KEYS = ["futa_hason_taskhub_v1", "futa_hason_taskhub_v2_clean", "futa_hason_taskhub_v3_auth"];
  const C = window.FUTA.constants;
  const CFG = window.FUTA.config;
  const listeners = new Set();

  let state = {
    loading: true,
    syncing: false,
    cloudError: "",
    sessionToken: null,
    currentUser: null,
    allowSelfRegister: true,
    departments: C.DEFAULT_DEPARTMENTS.map((d) => Object.assign({}, d)),
    users: [],
    projects: [],
    tasks: [],
    notifications: []
  };
  let orgManagers = null;
  let orgManagersLoading = false;
  let orgManagersError = '';
  async function loadOrgManagers(force = false) {
    if (!state.sessionToken || orgManagersLoading || (!force && (orgManagers !== null || orgManagersError))) return;
    if (force) orgManagersError = '';
    const token = state.sessionToken;
    orgManagersLoading = true;
    try {
      const result = await rpc('fhs_org_manager_list', { p_token: token });
      if (token === state.sessionToken) orgManagers = result || {};
    } catch (err) {
      if (token === state.sessionToken) orgManagersError = err.code === 'PGRST202' ? 'Hãy chạy organization_managers.sql trên Supabase.' : err.message;
    } finally {
      orgManagersLoading = false;
      if (token === state.sessionToken) emit();
    }
  }
  async function setOrgManager(group, manager) {
    try {
      await rpc('fhs_org_manager_set', { p_token: state.sessionToken, p_group: group, p_manager: manager || '' });
      orgManagers = Object.assign({}, orgManagers || {}, { [group]: manager || '' });
      emit();
      return { ok: true };
    } catch (err) { return { ok: false, error: err.message }; }
  }

  let syncTimer = null;

  function emit() {
    listeners.forEach((fn) => fn(state));
  }

  function subscribe(fn) {
    listeners.add(fn);
    return () => listeners.delete(fn);
  }

  // ===== Supabase PostgREST RPC Helper =====
  async function rpc(fnName, params) {
    const headers = {
      "Content-Type": "application/json",
      apikey: CFG.SUPABASE_KEY
    };
    // Legacy anon JWT keys also use Authorization Bearer; new sb_publishable_ keys only need apikey
    if (CFG.SUPABASE_KEY && CFG.SUPABASE_KEY.startsWith("eyJ")) {
      headers.Authorization = `Bearer ${CFG.SUPABASE_KEY}`;
    }

    const res = await fetch(`${CFG.SUPABASE_URL}/rest/v1/rpc/${fnName}`, {
      method: "POST",
      headers,
      body: JSON.stringify(params || {})
    });

    if (!res.ok) {
      let msg = `Lỗi kết nối máy chủ (${res.status})`;
      let code = '';
      try {
        const errJson = await res.json();
        if (errJson && errJson.message) msg = errJson.message;
        code = errJson?.code || '';
      } catch (_) {}
      const error = new Error(msg);
      error.code = code;
      error.status = res.status;
      throw error;
    }
    return res.json();
  }

  async function chatHistory(kind, target) {
    const params = { p_token: state.sessionToken, p_kind: kind, p_target: String(target) };
    try { return await rpc('fhs_chat_history_enriched', params); }
    catch (err) {
      if (err.code !== 'PGRST202') throw err;
      return kind === 'group'
        ? rpc('fhs_group_history_events', { p_token: state.sessionToken, p_group: Number(target) })
        : rpc('fhs_chat_history', params);
    }
  }

  function saveToken(token) {
    state.sessionToken = token || null;
    try {
      if (token) localStorage.setItem(SESSION_KEY, token);
      else localStorage.removeItem(SESSION_KEY);
    } catch (_) {}
  }

  function applyBootstrap(data) {
    state.currentUser = data.currentUser || null;
    state.allowSelfRegister = data.allowSelfRegister !== false;
    state.departments = Array.isArray(data.departments) && data.departments.length
      ? data.departments
      : C.DEFAULT_DEPARTMENTS.map((d) => Object.assign({}, d));
    state.users = Array.isArray(data.users) ? data.users : [];
    state.projects = Array.isArray(data.projects) ? data.projects : [];
    state.tasks = Array.isArray(data.tasks) ? data.tasks : [];
    state.notifications = Array.isArray(data.notifications) ? data.notifications : [];
    state.cloudError = "";
  }

  function stopAutoSync() {
    if (syncTimer) {
      clearInterval(syncTimer);
      syncTimer = null;
    }
  }

  function startAutoSync() {
    stopAutoSync();
    syncTimer = setInterval(() => {
      if (document.visibilityState === "visible" && state.sessionToken && !state.syncing) {
        refresh(true);
      }
    }, CFG.SYNC_INTERVAL_MS || 20000);
  }

  // ===== Initialization & Sync =====
  async function initCloud() {
    LEGACY_KEYS.forEach((k) => {
      try { localStorage.removeItem(k); } catch (_) {}
    });

    state.loading = true;
    state.cloudError = "";
    emit();

    let savedToken = null;
    try {
      savedToken = localStorage.getItem(SESSION_KEY);
    } catch (_) {}

    let initStage = "public";
    try {
      const pub = await rpc("fhs_public_info", {});
      if (pub) {
        state.allowSelfRegister = pub.allowSelfRegister !== false;
        if (Array.isArray(pub.departments) && pub.departments.length) {
          state.departments = pub.departments;
        }
      }

      if (savedToken) {
        state.sessionToken = savedToken;
        initStage = "session";
        const boot = await rpc("fhs_bootstrap", { p_token: savedToken });
        if (boot && boot.ok) {
          applyBootstrap(boot);
          startAutoSync();
        } else {
          saveToken(null);
          state.currentUser = null;
        }
      }
    } catch (err) {
      console.error("Cloud init error:", err);
      const stage = initStage === "public" ? "đọc thông tin hệ thống" : "tải phiên đăng nhập";
      if (err.code === "PGRST202") {
        state.cloudError = "Không tìm thấy hàm Supabase khi " + stage + ". Hãy kiểm tra các migration SQL của phiên bản đang dùng. Mã PGRST202.";
      } else if (err instanceof TypeError) {
        state.cloudError = "Không thể gửi yêu cầu đến Supabase khi " + stage + ". Hãy kiểm tra Internet và thử tải lại trang.";
      } else {
        state.cloudError = "Supabase báo lỗi khi " + stage + " (" + (err.code || err.status || "không rõ mã") + "): " + (err.message || "Vui lòng thử lại.");
      }
    } finally {
      state.loading = false;
      emit();
    }
  }

  async function refresh(silent) {
    if (!state.sessionToken) return { ok: false };
    if (!silent) {
      state.syncing = true;
      emit();
    }
    try {
      const boot = await rpc("fhs_bootstrap", { p_token: state.sessionToken });
      if (boot && boot.ok) {
        applyBootstrap(boot);
        return { ok: true };
      } else {
        saveToken(null);
        state.currentUser = null;
        stopAutoSync();
        return { ok: false, error: "Phiên đăng nhập đã hết hạn." };
      }
    } catch (err) {
      if (!silent) return { ok: false, error: err.message };
      return { ok: false };
    } finally {
      state.syncing = false;
      emit();
    }
  }

  window.addEventListener("focus", () => {
    if (state.sessionToken && !state.loading && !state.syncing) {
      refresh(true);
    }
  });

  // ===== Date & Status Helpers =====
  function todayStr() {
    const d = new Date();
    const yyyy = d.getFullYear();
    const mm = String(d.getMonth() + 1).padStart(2, "0");
    const dd = String(d.getDate()).padStart(2, "0");
    return `${yyyy}-${mm}-${dd}`;
  }

  function formatDate(dateStr) {
    if (!dateStr) return "—";
    const parts = String(dateStr).split("-");
    if (parts.length !== 3) return dateStr;
    return `${parts[2]}/${parts[1]}/${parts[0]}`;
  }

  function formatDateTime(iso) {
    if (!iso) return "";
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return iso;
    const dd = String(d.getDate()).padStart(2, "0");
    const mm = String(d.getMonth() + 1).padStart(2, "0");
    const hh = String(d.getHours()).padStart(2, "0");
    const mi = String(d.getMinutes()).padStart(2, "0");
    return `${dd}/${mm} ${hh}:${mi}`;
  }

  function diffDaysFromToday(dateStr) {
    if (!dateStr) return 0;
    const [y, m, d] = String(dateStr).split("-").map(Number);
    const target = new Date(y, m - 1, d);
    const now = new Date();
    now.setHours(0, 0, 0, 0);
    return Math.round((target - now) / 86400000);
  }

  function getTaskDueTime(task) {
    const entry = [...(task?.history || [])].reverse().find(h => Object.prototype.hasOwnProperty.call(h, 'dueTime'));
    return /^([01]\d|2[0-3]):[0-5]\d$/.test(entry?.dueTime || '') ? entry.dueTime : '';
  }

  function isTaskOverdue(task) {
    if (!task || task.status === "completed" || !task.dueDate) return false;
    const time = getTaskDueTime(task);
    if (time && task.dueDate === todayStr()) return new Date(task.dueDate + "T" + time + ":00").getTime() < Date.now();
    return task.dueDate < todayStr();
  }

  function getDisplayStatus(task) {
    return isTaskOverdue(task) ? "overdue" : task.status;
  }

  // ===== Entity Lookups =====
  const getDepartments = () => state.departments;
  const getUsers = () => state.users;
  const getProjects = () => state.projects;
  const getUser = (id) => state.users.find((u) => u.id === id) || null;
  const getDept = (id) => {
    if (id === "BLD") return { id: "BLD", name: "Ban lãnh đạo", color: "#f15a24", desc: "Điều hành chung" };
    return state.departments.find((d) => d.id === id) || { id: id || "?", name: id || "Chưa phân phòng", color: "#64748b" };
  };
  const getProject = (id) => state.projects.find((p) => p.id === id) || null;
  const currentUser = () => state.currentUser;
  const isAdmin = (user) => {
    const u = user || currentUser();
    return !!u && (u.tier === 1 || u.isAdmin === true);
  };
  const hasAnyUsers = () => state.users.length > 0;
  async function savePhone(userId, phone) {
    if (phone == null) return '';
    try {
      await rpc('fhs_user_phone_set', { p_token: state.sessionToken, p_user: userId, p_phone: String(phone).trim() });
      return '';
    } catch (err) { return 'Chưa lưu số điện thoại: ' + err.message; }
  }

  // ===== Auth Actions (Cloud RPC) =====
  async function login(username, password) {
    try {
      const res = await rpc("fhs_login", { p_username: username, p_password: password });
      if (!res || !res.ok) return { ok: false, error: res?.error || "Đăng nhập thất bại." };
      saveToken(res.token);
      const boot = await rpc("fhs_bootstrap", { p_token: res.token });
      if (boot && boot.ok) applyBootstrap(boot);
      startAutoSync();
      emit();
      return { ok: true, user: res.user };
    } catch (err) {
      return { ok: false, error: err.message };
    }
  }

  async function register(payload) {
    try {
      const res = await rpc("fhs_register", {
        p_name: payload.name,
        p_username: payload.username,
        p_password: payload.password,
        p_dept_id: payload.deptId || "VH",
        p_role: payload.role || "Nhân viên thực hiện"
      });
      if (!res || !res.ok) return { ok: false, error: res?.error || "Đăng ký thất bại." };
      saveToken(res.token);
      const warning = payload.phone ? await savePhone(res.user.id, payload.phone) : '';
      const boot = await rpc("fhs_bootstrap", { p_token: res.token });
      if (boot && boot.ok) applyBootstrap(boot);
      startAutoSync();
      emit();
      return { ok: true, user: res.user, warning };
    } catch (err) {
      return { ok: false, error: err.message };
    }
  }

  async function logout() {
    orgManagers = null;
    orgManagersError = '';
    const oldToken = state.sessionToken;
    saveToken(null);
    state.currentUser = null;
    state.tasks = [];
    state.projects = [];
    state.users = [];
    state.notifications = [];
    stopAutoSync();
    emit();
    if (oldToken) {
      try { await rpc("fhs_logout", { p_token: oldToken }); } catch (_) {}
    }
  }

  async function createAccount(payload) {
    try {
      const res = await rpc("fhs_admin_create_user", {
        p_token: state.sessionToken,
        p_name: payload.name,
        p_username: payload.username,
        p_password: payload.password,
        p_role: payload.role || "",
        p_tier: Number(payload.tier) || 3,
        p_dept_id: payload.deptId || "VH"
      });
      if (!res || !res.ok) return { ok: false, error: res?.error || "Không thể tạo tài khoản." };
      const warning = payload.phone ? await savePhone(res.user.id, payload.phone) : '';
      await refresh(true);
      return { ok: true, user: res.user, warning };
    } catch (err) {
      return { ok: false, error: err.message };
    }
  }

  async function updateAccount(userId, patch) {
    const target = getUser(userId);
    if (!target) return { ok: false, error: "Không tìm thấy tài khoản." };
    try {
      const res = await rpc("fhs_admin_update_user", {
        p_token: state.sessionToken,
        p_user_id: userId,
        p_name: patch.name != null ? patch.name : target.name,
        p_role: patch.role != null ? patch.role : target.role,
        p_tier: patch.tier != null ? Number(patch.tier) : target.tier,
        p_dept_id: patch.deptId != null ? patch.deptId : target.deptId,
        p_status: patch.status != null ? patch.status : target.status
      });
      if (!res || !res.ok) return { ok: false, error: res?.error || "Cập nhật thất bại." };
      const warning = patch.phone !== undefined ? await savePhone(userId, patch.phone) : '';
      await refresh(true);
      return { ok: true, user: res.user, warning };
    } catch (err) {
      return { ok: false, error: err.message };
    }
  }

  async function changeOwnPassword(currentPassword, newPassword) {
    try {
      const res = await rpc("fhs_change_password", {
        p_token: state.sessionToken,
        p_current_password: currentPassword,
        p_new_password: newPassword
      });
      return res || { ok: false, error: "Đổi mật khẩu thất bại." };
    } catch (err) {
      return { ok: false, error: err.message };
    }
  }

  async function adminResetPassword(userId, newPassword) {
    try {
      const res = await rpc("fhs_admin_reset_password", {
        p_token: state.sessionToken,
        p_user_id: userId,
        p_new_password: newPassword
      });
      return res || { ok: false, error: "Đặt lại mật khẩu thất bại." };
    } catch (err) {
      return { ok: false, error: err.message };
    }
  }

  async function toggleAccountLock(userId) {
    const u = getUser(userId);
    if (!u) return { ok: false, error: "Không tìm thấy tài khoản." };
    return updateAccount(userId, { status: u.status === "locked" ? "active" : "locked" });
  }

  async function deleteAccount(userId) {
    try {
      const res = await rpc("fhs_admin_delete_user", { p_token: state.sessionToken, p_user_id: userId });
      if (!res || !res.ok) return { ok: false, error: res?.error || "Xóa tài khoản thất bại." };
      await refresh(true);
      return { ok: true };
    } catch (err) {
      return { ok: false, error: err.message };
    }
  }

  async function setAllowSelfRegister(flag) {
    try {
      await rpc("fhs_set_self_register", { p_token: state.sessionToken, p_allow: Boolean(flag) });
      state.allowSelfRegister = Boolean(flag);
      emit();
    } catch (err) {
      console.error(err);
    }
  }

  // ===== Departments & Projects =====
  async function addDepartment(payload) {
    try {
      const color = payload.color || C.AVATAR_COLORS[state.departments.length % C.AVATAR_COLORS.length];
      const res = await rpc("fhs_add_department", {
        p_token: state.sessionToken,
        p_id: payload.id,
        p_name: payload.name,
        p_color: color,
        p_desc: payload.desc || ""
      });
      if (!res || !res.ok) return { ok: false, error: res?.error || "Lỗi thêm phòng ban." };
      await refresh(true);
      return { ok: true };
    } catch (err) {
      return { ok: false, error: err.message };
    }
  }

  async function deleteDepartment(deptId) {
    try {
      const res = await rpc("fhs_delete_department", { p_token: state.sessionToken, p_id: deptId });
      if (!res || !res.ok) return { ok: false, error: res?.error || "Không thể xóa phòng ban." };
      await refresh(true);
      return { ok: true };
    } catch (err) {
      return { ok: false, error: err.message };
    }
  }

  async function addProject(payload) {
    const id = "PRJ-" + String(Date.now()).slice(-6);
    const code = String(payload.code || "").trim().toUpperCase();
    const color = payload.color || C.AVATAR_COLORS[state.projects.length % C.AVATAR_COLORS.length];
    try {
      const res = await rpc("fhs_add_project", {
        p_token: state.sessionToken,
        p_id: id,
        p_code: code,
        p_name: payload.name,
        p_owner_id: payload.ownerId || currentUser()?.id || "",
        p_color: color,
        p_target_date: payload.targetDate || ""
      });
      if (!res || !res.ok) return { ok: false, error: res?.error || "Lỗi tạo dự án." };
      await refresh(true);
      return { ok: true, project: { id, code, name: payload.name } };
    } catch (err) {
      return { ok: false, error: err.message };
    }
  }

  async function editProject(id, payload) {
    try {
      const res = await rpc('fhs_update_project', { p_token:state.sessionToken, p_id:id, p_code:payload.code, p_name:payload.name, p_owner_id:payload.ownerId, p_target_date:payload.targetDate || '' });
      if (!res?.ok) return { ok:false, error:res?.error || 'Không lưu được dự án.' };
      await refresh(true); return { ok:true };
    } catch (err) { return { ok:false, error:err.code === 'PGRST202' ? 'Hãy chạy organization_edit.sql trên Supabase.' : err.message }; }
  }
  async function deleteProject(projectId) {
    try {
      const res = await rpc("fhs_delete_project", { p_token: state.sessionToken, p_id: projectId });
      if (!res || !res.ok) return { ok: false, error: res?.error || "Không thể xóa dự án." };
      await refresh(true);
      return { ok: true };
    } catch (err) {
      return { ok: false, error: err.message };
    }
  }

  async function clearAllDataExceptAccounts() {
    try {
      await rpc("fhs_clear_work_data", { p_token: state.sessionToken });
      await refresh(true);
    } catch (err) {
      console.error(err);
    }
  }

  // ===== Permissions =====
  function isTaskVisibleToUser(task, user) {
    const u = user || currentUser();
    if (!u) return false;
    if (u.tier === 1 || u.isAdmin) return true;
    const uid = u.id;
    const isDirect =
      task.assignerId === uid ||
      task.assigneeId === uid ||
      task.reviewerId === uid ||
      (task.collaboratorIds || []).includes(uid);
    if (u.tier === 2) return task.deptId === u.deptId || isDirect;
    return isDirect || task.deptId === u.deptId;
  }

  function getScopedTasks(user) {
    const u = user || currentUser();
    if (!u) return [];
    return state.tasks.filter((t) => isTaskVisibleToUser(t, u));
  }

  function canEditTask(task, user) {
    const u = user || currentUser();
    if (!u) return false;
    if (u.tier === 1 || u.isAdmin) return true;
    if (u.tier === 2 && (task.deptId === u.deptId || task.assignerId === u.id)) return true;
    return task.assignerId === u.id;
  }

  function canDeleteTask(task, user) {
    const u = user || currentUser();
    if (!u) return false;
    if (u.tier === 1 || u.isAdmin) return true;
    return task.assignerId === u.id;
  }

  function canReviewTask(task, user) {
    const u = user || currentUser();
    if (!u) return false;
    if (u.tier === 1 || u.isAdmin) return true;
    if (task.reviewerId === u.id || task.assignerId === u.id) return true;
    if (u.tier === 2 && task.deptId === u.deptId) return true;
    return false;
  }

  function computeMetrics(tasks) {
    const list = tasks || state.tasks;
    const total = list.length;
    let pendingConfirm = 0;
    let inProgress = 0;
    let pendingReview = 0;
    let completed = 0;
    let overdue = 0;
    let completedOnTime = 0;

    list.forEach((t) => {
      const ds = getDisplayStatus(t);
      if (ds === "overdue") overdue++;
      if (t.status === "pending_confirm") pendingConfirm++;
      else if (t.status === "in_progress") inProgress++;
      else if (t.status === "pending_review") pendingReview++;
      else if (t.status === "completed") {
        completed++;
        if (!t.completedAt || !t.dueDate || t.completedAt <= t.dueDate) completedOnTime++;
      }
    });

    const denominator = completed + overdue;
    const onTimeRate = denominator > 0 ? Math.round((completedOnTime / denominator) * 100) : total === 0 ? 0 : 100;
    const completionRate = total > 0 ? Math.round((completed / total) * 100) : 0;
    const avgProgress = total > 0 ? Math.round(list.reduce((s, t) => s + (Number(t.progress) || 0), 0) / total) : 0;

    return { total, pendingConfirm, inProgress, pendingReview, completed, overdue, completedOnTime, onTimeRate, completionRate, avgProgress };
  }

  // ===== Notifications =====
  async function pushNotification(notif) {
    const item = {
      id: "n_" + Date.now() + "_" + Math.floor(Math.random() * 1000),
      type: notif.type || "assign",
      title: notif.title,
      message: notif.message,
      taskId: notif.taskId || null,
      time: new Date().toISOString(),
      read: false
    };
    try {
      const result = await rpc("fhs_push_notification", { p_token: state.sessionToken, p_notif: item });
      if (!result?.ok) throw new Error(result?.error || 'Không tạo được thông báo');
      await refresh(true);
    } catch (e) {
      console.warn("pushNotification error:", e);
    }
  }

  async function markAllNotificationsRead() {
    state.notifications = state.notifications.map((n) => Object.assign({}, n, { read: true }));
    emit();
    try { await rpc("fhs_mark_notifs_read", { p_token: state.sessionToken, p_id: null }); } catch (_) {}
  }

  async function markNotificationRead(id) {
    state.notifications = state.notifications.map((n) => (n.id === id ? Object.assign({}, n, { read: true }) : n));
    emit();
    try { await rpc("fhs_mark_notifs_read", { p_token: state.sessionToken, p_id: id }); } catch (_) {}
  }

  // ===== Tasks CRUD & Workflow (Optimistic + Cloud Sync) =====
  async function persistTask(task) {
    try {
      await rpc("fhs_upsert_task", { p_token: state.sessionToken, p_task: task });
    } catch (err) {
      console.error("Failed to save task:", err);
      throw err;
    }
  }

  function nextTaskId() {
    let maxNum = 0;
    state.tasks.forEach((t) => {
      const m = /^FHS-(\d+)$/.exec(t.id);
      if (m) maxNum = Math.max(maxNum, Number(m[1]));
    });
    return "FHS-" + String(maxNum + 1).padStart(3, "0");
  }

  function addTask(payload) {
    const u = currentUser();
    if (!u) return null;
    const task = {
      id: nextTaskId(),
      title: payload.title.trim(),
      description: (payload.description || "").trim(),
      deptId: payload.deptId,
      projectId: payload.projectId || "",
      assignerId: u.id,
      assigneeId: payload.assigneeId || u.id,
      collaboratorIds: payload.collaboratorIds || [],
      reviewerId: payload.reviewerId || u.id,
      startDate: payload.startDate || todayStr(),
      dueDate: payload.dueDate,
      priority: payload.priority || "medium",
      status: "pending_confirm",
      progress: 0,
      deliverable: (payload.deliverable || "").trim(),
      attachments: payload.attachments || [],
      comments: [],
      history: [{ dueTime: payload.dueTime || "", text: `${u.name} đã tạo và giao việc cho ${getUser(payload.assigneeId || u.id)?.name || "nhân sự"}`, time: new Date().toISOString() }],
      completedAt: null,
      delayCause: "",
      delayPlan: "",
      delayHandlingStatus: ""
    };
    state.tasks.unshift(task);
    emit();
    persistTask(task).then(() => pushNotification({
      type: "assign",
      title: `Giao việc mới: ${task.id}`,
      message: `${u.name} đã giao "${task.title}" cho ${getUser(task.assigneeId)?.name || "nhân sự"}.`,
      taskId: task.id
    })).catch(() => {});
    return task;
  }

  function updateTask(id, patch, historyNote) {
    const idx = state.tasks.findIndex((t) => t.id === id);
    if (idx === -1) return null;
    const t = state.tasks[idx];
    const updated = Object.assign({}, t, patch);
    if (historyNote) {
      updated.history = [...(t.history || []), { text: historyNote, time: new Date().toISOString() }];
    }
    state.tasks[idx] = updated;
    emit();
    persistTask(updated).catch(() => {});
    return updated;
  }

  function deleteTask(id) {
    state.tasks = state.tasks.filter((t) => t.id !== id);
    emit();
    rpc("fhs_delete_task", { p_token: state.sessionToken, p_id: id }).catch(() => {});
  }

  function confirmTask(id) {
    const u = currentUser();
    const t = state.tasks.find((x) => x.id === id);
    if (!t || !u) return;
    updateTask(id, { status: "in_progress", progress: Math.max(t.progress || 0, 10) }, `${u.name} đã xác nhận tiếp nhận nhiệm vụ và bắt đầu thực hiện`);
  }

  function updateProgress(id, progress, note) {
    const u = currentUser();
    const t = state.tasks.find((x) => x.id === id);
    if (!t || !u) return;
    const val = Math.max(0, Math.min(100, Number(progress) || 0));
    const comments = [...(t.comments || [])];
    if (note && note.trim()) {
      comments.push({ id: "c_" + Date.now(), userId: u.id, text: `[Cập nhật ${val}%] ${note.trim()}`, time: new Date().toISOString(), type: "comment" });
    }
    const status = t.status === "pending_confirm" && val > 0 ? "in_progress" : t.status;
    updateTask(id, { progress: val, status, comments }, `${u.name} cập nhật tiến độ lên ${val}%`);
  }

  function submitForReview(id, note) {
    const u = currentUser();
    const t = state.tasks.find((x) => x.id === id);
    if (!t || !u) return;
    const comments = [...(t.comments || [])];
    if (note && note.trim()) {
      comments.push({ id: "c_" + Date.now(), userId: u.id, text: `[Báo cáo hoàn thành] ${note.trim()}`, time: new Date().toISOString(), type: "comment" });
    }
    updateTask(id, { status: "pending_review", progress: 100, comments }, `${u.name} đã hoàn thành và gửi yêu cầu nghiệm thu`);
    pushNotification({ type: "review", title: `Chờ nghiệm thu: ${t.id}`, message: `${u.name} đề nghị nghiệm thu nhiệm vụ "${t.title}".`, taskId: t.id });
  }

  function approveTask(id, note) {
    const u = currentUser();
    const t = state.tasks.find((x) => x.id === id);
    if (!t || !u) return;
    const comments = [...(t.comments || [])];
    if (note && note.trim()) {
      comments.push({ id: "c_" + Date.now(), userId: u.id, text: `[Nghiệm thu đạt] ${note.trim()}`, time: new Date().toISOString(), type: "directive" });
    }
    updateTask(id, { status: "completed", progress: 100, completedAt: todayStr(), comments }, `${u.name} đã nghiệm thu hoàn thành công việc`);
    pushNotification({ type: "done", title: `Hoàn thành: ${t.id}`, message: `${u.name} đã nghiệm thu đạt "${t.title}".`, taskId: t.id });
  }

  function returnTaskForRevision(id, reason) {
    const u = currentUser();
    const t = state.tasks.find((x) => x.id === id);
    if (!t || !u) return;
    const comments = [...(t.comments || [])];
    comments.push({ id: "c_" + Date.now(), userId: u.id, text: `[Yêu cầu bổ sung] ${reason || "Đề nghị rà soát và hoàn thiện lại kết quả đầu ra."}`, time: new Date().toISOString(), type: "directive" });
    updateTask(id, { status: "in_progress", progress: Math.min(t.progress || 85, 85), comments }, `${u.name} yêu cầu bổ sung, trả lại trạng thái Đang thực hiện`);
    pushNotification({ type: "review", title: `Yêu cầu bổ sung: ${t.id}`, message: `${u.name} trả lại nhiệm vụ "${t.title}" để hoàn thiện thêm.`, taskId: t.id });
  }

  function requestUpdate(id, message) {
    const u = currentUser();
    const t = state.tasks.find((x) => x.id === id);
    if (!t || !u) return;
    const comments = [...(t.comments || [])];
    comments.push({ id: "c_" + Date.now(), userId: u.id, text: `[Yêu cầu cập nhật] ${message || "Vui lòng báo cáo ngay tình hình thực hiện và các vướng mắc."}`, time: new Date().toISOString(), type: "directive" });
    updateTask(id, { comments }, `${u.name} gửi yêu cầu báo cáo tiến độ`);
    pushNotification({ type: "overdue", title: `Nhắc tiến độ: ${t.id}`, message: `${u.name} yêu cầu cập nhật tiến độ cho "${t.title}".`, taskId: t.id });
  }

  let taskChatQueue = Promise.resolve();
  function taskChatChange(id, change) {
    const job = taskChatQueue.catch(() => {}).then(async () => {
      const fresh = await refresh(true);
      if (!fresh.ok) throw new Error('Không đồng bộ được dữ liệu. Vui lòng thử lại.');
      const user = currentUser(), task = state.tasks.find(t => t.id === id);
      if (!user || !task || !isTaskVisibleToUser(task, user)) throw new Error('Không mở được công việc.');
      const comments = (task.comments || []).map((c, i) => ({ ...c, id: c.id || 'legacy_' + i }));
      change(comments, user);
      const updated = { ...task, comments };
      await persistTask(updated);
      const index = state.tasks.findIndex(t => t.id === id);
      if (index >= 0) state.tasks[index] = { ...state.tasks[index], comments };
      emit();
      return user;
    });
    taskChatQueue = job;
    return job;
  }
  async function sendTaskChat(id, text, directive, replyId, mentionIds) {
    const body = String(text || '').trim();
    if (!body || body.length > 4000) throw new Error('Nội dung phải từ 1 đến 4000 ký tự.');
    const user = await taskChatChange(id, (comments, me) => {
      if (replyId && !comments.some(c => c.id === replyId)) throw new Error('Không tìm thấy tin gốc.');
      comments.push({ id: 'c_' + (globalThis.crypto?.randomUUID?.() || Date.now() + '_' + Math.random().toString(36).slice(2)),
        userId: me.id, text: body, time: new Date().toISOString(), type: directive ? 'directive' : 'comment',
        replyId: replyId || null, mentionIds: Array.isArray(mentionIds) ? mentionIds : [] });
    });
    pushNotification({ type: 'chat', title: (directive ? 'Chỉ đạo mới' : 'Trao đổi mới') + ': ' + id,
      message: user.name + ': ' + body.slice(0, 90), taskId: id });
  }
  function reactTaskChat(id, commentId, reaction) {
    if (!['like','heart','angry'].includes(reaction)) return Promise.reject(new Error('Cảm xúc không hợp lệ.'));
    return taskChatChange(id, (comments, me) => {
      const c = comments.find(x => x.id === commentId);
      if (!c) throw new Error('Không tìm thấy tin nhắn.');
      const reactions = { ...(c.reactions || {}) }, users = Array.isArray(reactions[reaction]) ? reactions[reaction] : [];
      reactions[reaction] = users.includes(me.id) ? users.filter(x => x !== me.id) : [...users, me.id];
      c.reactions = reactions;
    });
  }

  function sendComment(id, text, type) {
    const u = currentUser();
    const t = state.tasks.find((x) => x.id === id);
    if (!t || !u || !text.trim()) return;
    const comments = [...(t.comments || []), { id: "c_" + Date.now(), userId: u.id, text: text.trim(), time: new Date().toISOString(), type: type || (u.tier === 1 ? "directive" : "comment") }];
    updateTask(id, { comments });
    pushNotification({ type: "chat", title: `${type === "directive" ? "Chỉ đạo mới" : "Trao đổi mới"}: ${t.id}`, message: `${u.name}: ${text.trim().slice(0, 90)}`, taskId: t.id });
  }

  function addAttachment(id, attachment) {
    const u = currentUser();
    const t = state.tasks.find((x) => x.id === id);
    if (!t || !u) return;
    const atts = [...(t.attachments || []), Object.assign({ id: "a_" + Date.now(), addedBy: u.name, addedAt: todayStr() }, attachment)];
    updateTask(id, { attachments: atts }, `${u.name} đính kèm tệp "${attachment.name}"`);
  }

  function saveDelayInfo(id, delayCause, delayHandlingStatus, delayPlan) {
    const u = currentUser();
    if (!u) return;
    updateTask(id, { delayCause, delayHandlingStatus, delayPlan }, `${u.name} cập nhật nguyên nhân quá hạn: ${delayCause || "Chưa phân loại"} (${delayHandlingStatus})`);
  }

  function sendOverdueAlert(id) {
    const u = currentUser();
    const t = state.tasks.find((x) => x.id === id);
    if (!t || !u) return;
    const overdueDays = Math.abs(diffDaysFromToday(t.dueDate));
    const assignee = getUser(t.assigneeId)?.name || "Nhân sự";
    pushNotification({ type: "overdue", title: `Cảnh báo quá hạn khẩn: ${t.id}`, message: `Đã gửi cảnh báo tới ${assignee}, Trưởng phòng ${getDept(t.deptId).name} và BLĐ (${overdueDays} ngày trễ).`, taskId: t.id });
    updateTask(id, {}, `${u.name} kích hoạt cảnh báo quá hạn đến người thực hiện & quản lý liên quan`);
  }

  window.FUTA = window.FUTA || {};
  window.FUTA.store = {
    loadOrgManagers,
    setOrgManager,
    getOrgManagers: () => ({ managers: orgManagers || {}, error: orgManagersError, loaded: orgManagers !== null }),
    getState: () => state,
    subscribe,
    initCloud,
    refresh,
    todayStr,
    formatDate,
    formatDateTime,
    diffDaysFromToday,
    isTaskOverdue,
    getTaskDueTime,
    getDisplayStatus,
    getDepartments,
    getUsers,
    getProjects,
    getUser,
    getDept,
    getProject,
    hasAnyUsers,
    currentUser,
    isAdmin,
    login,
    register,
    logout,
    createAccount,
    updateAccount,
    changeOwnPassword,
    adminResetPassword,
    toggleAccountLock,
    deleteAccount,
    setAllowSelfRegister,
    addDepartment,
    deleteDepartment,
    getOrgHistory: (kind,id) => rpc("fhs_org_history", {p_token:state.sessionToken,p_kind:kind,p_id:id}),
    noticeDetails: id => rpc('fhs_notice_details',{p_token:state.sessionToken,p_id:Number(id)}),
    noticeUpdate: (id,title,dept,body,files) => rpc('fhs_notice_update',{p_token:state.sessionToken,p_id:Number(id),p_title:title,p_dept:dept,p_body:body,p_files:files}),
    noticeExtraFile: (id,index) => rpc('fhs_notice_extra_file',{p_token:state.sessionToken,p_id:Number(id),p_index:index}),
    noticeList: () => rpc('fhs_notice_list',{p_token:state.sessionToken}),
    noticeCreate: (title,dept,body,name,pdf) => rpc('fhs_notice_create',{p_token:state.sessionToken,p_title:title,p_dept:dept,p_body:body,p_file_name:name,p_pdf:pdf}),
    noticeFile: id => rpc('fhs_notice_file',{p_token:state.sessionToken,p_id:Number(id)}),
    addProject,
    editProject,
    deleteProject,
    clearAllDataExceptAccounts,
    isTaskVisibleToUser,
    getScopedTasks,
    canEditTask,
    canDeleteTask,
    canReviewTask,
    computeMetrics,
    addTask,
    updateTask,
    deleteTask,
    confirmTask,
    updateProgress,
    submitForReview,
    approveTask,
    returnTaskForRevision,
    requestUpdate,
    sendComment,
    sendTaskChat,
    reactTaskChat,
    addAttachment,
    saveDelayInfo,
    sendOverdueAlert,
    markAllNotificationsRead,
    markNotificationRead,
    getDirectUnread: () => rpc('fhs_direct_unread', { p_token: state.sessionToken }),
    getGroupUnread: async () => {
      try { return await rpc('fhs_group_unread_mentions', { p_token: state.sessionToken }); }
      catch (err) {
        if (err.code !== 'PGRST202') throw err;
        return rpc('fhs_group_unread', { p_token: state.sessionToken });
      }
    },
    markDirectRead: (peer, id) => rpc('fhs_direct_read_mark', { p_token: state.sessionToken, p_peer: peer, p_through: Number(id) }),
    clearDirectChat: peer => rpc('fhs_direct_clear', { p_token: state.sessionToken, p_peer: peer }),
    updateOwnProfile: async (phone, email, bio, photo = null) => {
      try {
        const params = { p_token: state.sessionToken, p_phone: phone, p_work_email: email, p_bio: bio };
        if (photo === null) await rpc('fhs_own_profile_update', params);
        else await rpc('fhs_own_profile_photo_update', { ...params, p_photo: photo });
        await refresh(true); return { ok: true };
      } catch (err) { return { ok: false, error: err.message }; }
    },
    createRecurring: async (task, lead) => {
      const result = await rpc('fhs_recurring_create', { p_token: state.sessionToken, p_task: task, p_lead: lead });
      await refresh(true); return result;
    },
    listRecurring: () => rpc('fhs_recurring_list', { p_token: state.sessionToken }),
    toggleRecurring: (id, active) => rpc('fhs_recurring_toggle', { p_token: state.sessionToken, p_id: id, p_active: active }),
    markGroupRead: (group, id) => rpc('fhs_group_read_mark', { p_token: state.sessionToken, p_group: Number(group), p_through: Number(id) }),
    chatFileSend: (kind, target, body, file, data) => rpc('fhs_chat_file_send', { p_token: state.sessionToken, p_kind: kind, p_target: String(target), p_body: body, p_name: file.name, p_mime: file.type || 'application/octet-stream', p_data: data }),
    chatFileGet: (id) => rpc('fhs_chat_file_get', { p_token: state.sessionToken, p_file: Number(id) }),
    chatInbox: () => rpc('fhs_chat_inbox', { p_token: state.sessionToken }),
    chatReplySend: (kind, target, id, body) => rpc('fhs_chat_reply_send', { p_token: state.sessionToken, p_kind: kind, p_target: String(target), p_original: Number(id), p_body: body }),
    chatReact: (kind, target, id, reaction) => rpc('fhs_chat_react', { p_token: state.sessionToken, p_kind: kind, p_target: String(target), p_message: Number(id), p_reaction: reaction }),
    chatReactionPeople: (kind, target, id) => rpc('fhs_chat_reaction_people', { p_token: state.sessionToken, p_kind: kind, p_target: String(target), p_message: Number(id) }),
    chatOriginal: (kind, target, id) => rpc('fhs_chat_original', { p_token: state.sessionToken, p_kind: kind, p_target: String(target), p_id: Number(id) }),
    chatRecall: (kind, id) => rpc('fhs_chat_recall', { p_token: state.sessionToken, p_kind: kind, p_id: Number(id) }),
    dissolveGroup: (id) => rpc('fhs_group_dissolve', { p_token: state.sessionToken, p_group: Number(id) }),
    renameGroup: (id, name) => rpc('fhs_group_rename', { p_token: state.sessionToken, p_group: Number(id), p_name: name }),
    syncGroupChat: async (group) => {
      const result = await rpc('fhs_group_sync', { p_token: state.sessionToken, p_group: group ? Number(group) : null });
      try {
        const photos = await rpc('fhs_group_photos', { p_token: state.sessionToken });
        (result.groups || []).forEach(g => { g.avatarUrl = photos[String(g.id)] || ''; });
      } catch (err) { if (err.code !== 'PGRST202') throw err; }
      if (group) {
        result.messages = [];
        if ((result.groups || []).some(g => String(g.id) === String(group))) {
          result.messages = await chatHistory('group', group);
        }
      }
      return result;
    },
    createGroupChat: (name, members, task) => rpc('fhs_group_create', { p_token: state.sessionToken, p_name: name, p_members: members, p_task: task || null }),
    updateGroupPhoto: (group, photo) => rpc('fhs_group_photo_update', { p_token: state.sessionToken, p_group: Number(group), p_photo: photo }),
    leaveGroup: group => rpc('fhs_group_leave', { p_token: state.sessionToken, p_group: Number(group) }),
    kickGroupMember: (group, user) => rpc('fhs_group_kick', { p_token: state.sessionToken, p_group: Number(group), p_user: user }),
    inviteGroupMembers: (group, users) => rpc('fhs_group_invite', { p_token: state.sessionToken, p_group: Number(group), p_users: users }),
    sendGroupChat: (group, message) => rpc('fhs_group_send', { p_token: state.sessionToken, p_group: Number(group), p_message: message }),
    syncDirectChat: async (peerId) => {
      const result = await rpc('fhs_direct_sync', { p_token: state.sessionToken, p_peer: peerId || null });
      if (peerId) result.messages = await chatHistory('direct', peerId);
      return result;
    },
    sendDirectChat: (peerId, message) => rpc("fhs_direct_send", { p_token: state.sessionToken, p_peer: peerId, p_message: message })
  };
})();
