(function () {
  const LEGACY_STORAGE_KEY = "futa_hason_taskhub_v1";
  const PREV_STORAGE_KEY = "futa_hason_taskhub_v2_clean";
  const STORAGE_KEY = "futa_hason_taskhub_v3_auth";
  const C = window.FUTA.constants;
  const listeners = new Set();

  function createDefaultAdmin() {
    const salt = makeSalt();
    return {
      id: "u_admin",
      name: "Quản trị viên FUTA Hà Sơn",
      username: "admin",
      email: "admin@futahason.vn",
      role: "Ban lãnh đạo / Quản trị hệ thống",
      tier: 1,
      isAdmin: true,
      deptId: "BLD",
      initials: "QT",
      color: "#f15a24",
      status: "active",
      passwordSalt: salt,
      passwordHash: hashPassword("admin123", salt),
      createdAt: new Date().toISOString()
    };
  }

  // Compact pure-JS SHA-256 (works reliably on both HTTPS and offline file://)
  function sha256(ascii) {
    function rightRotate(value, amount) {
      return (value >>> amount) | (value << (32 - amount));
    }
    const mathPow = Math.pow;
    const maxWord = mathPow(2, 32);
    let result = "";
    const words = [];
    const utf8 = unescape(encodeURIComponent(ascii));
    const asciiBitLength = utf8.length * 8;
    const hash = [];
    const k = [];
    let primeCounter = 0;
    const isComposite = {};
    for (let candidate = 2; primeCounter < 64; candidate++) {
      if (!isComposite[candidate]) {
        for (let i = 0; i < 313; i += candidate) isComposite[i] = candidate;
        hash[primeCounter] = (mathPow(candidate, 0.5) * maxWord) | 0;
        k[primeCounter++] = (mathPow(candidate, 1 / 3) * maxWord) | 0;
      }
    }
    let str = utf8 + "\x80";
    while ((str.length % 64) - 56) str += "\x00";
    for (let i = 0; i < str.length; i++) {
      const j = str.charCodeAt(i);
      words[i >> 2] |= j << (((3 - i) % 4) * 8);
    }
    words[words.length] = (asciiBitLength / maxWord) | 0;
    words[words.length] = asciiBitLength;
    for (let j = 0; j < words.length; ) {
      const w = words.slice(j, (j += 16));
      const oldHash = hash.slice(0);
      for (let i = 0; i < 64; i++) {
        const w15 = w[i - 15], w2 = w[i - 2];
        const a = hash[0], e = hash[4];
        const temp1 =
          hash[7] +
          (rightRotate(e, 6) ^ rightRotate(e, 11) ^ rightRotate(e, 25)) +
          ((e & hash[5]) ^ (~e & hash[6])) +
          k[i] +
          (w[i] =
            i < 16
              ? w[i]
              : (w[i - 16] +
                  (rightRotate(w15, 7) ^ rightRotate(w15, 18) ^ (w15 >>> 3)) +
                  w[i - 7] +
                  (rightRotate(w2, 17) ^ rightRotate(w2, 19) ^ (w2 >>> 10))) |
                0);
        const temp2 =
          (rightRotate(a, 2) ^ rightRotate(a, 13) ^ rightRotate(a, 22)) +
          ((a & hash[1]) ^ (a & hash[2]) ^ (hash[1] & hash[2]));
        hash.unshift((temp1 + temp2) | 0);
        hash[4] = (hash[4] + temp1) | 0;
        hash.length = 8;
      }
      for (let i = 0; i < 8; i++) hash[i] = (hash[i] + oldHash[i]) | 0;
    }
    for (let i = 0; i < 8; i++) {
      for (let j = 3; j + 1; j--) {
        const b = (hash[i] >> (j * 8)) & 255;
        result += (b < 16 ? "0" : "") + b.toString(16);
      }
    }
    return result;
  }

  function makeSalt() {
    if (window.crypto && window.crypto.getRandomValues) {
      const arr = new Uint8Array(12);
      window.crypto.getRandomValues(arr);
      return Array.from(arr, (b) => b.toString(16).padStart(2, "0")).join("");
    }
    return Math.random().toString(36).slice(2) + Date.now().toString(36);
  }

  function hashPassword(password, salt) {
    return sha256(`FUTA_HS::${salt}::${password}`);
  }

  function makeInitials(fullName) {
    const parts = String(fullName || "").trim().split(/\s+/).filter(Boolean);
    if (!parts.length) return "NV";
    if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
    return (parts[parts.length - 2][0] + parts[parts.length - 1][0]).toUpperCase();
  }

  function todayStr() {
    const d = new Date();
    const yyyy = d.getFullYear();
    const mm = String(d.getMonth() + 1).padStart(2, "0");
    const dd = String(d.getDate()).padStart(2, "0");
    return `${yyyy}-${mm}-${dd}`;
  }

  function formatDate(dateStr) {
    if (!dateStr) return "—";
    const parts = dateStr.split("-");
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
    const [y, m, d] = dateStr.split("-").map(Number);
    const target = new Date(y, m - 1, d);
    const now = new Date();
    now.setHours(0, 0, 0, 0);
    return Math.round((target - now) / 86400000);
  }

  function isTaskOverdue(task) {
    if (!task || task.status === "completed" || !task.dueDate) return false;
    return task.dueDate < todayStr();
  }

  function getDisplayStatus(task) {
    return isTaskOverdue(task) ? "overdue" : task.status;
  }

  function createEmptyState() {
    return {
      sessionUserId: null,
      allowSelfRegister: true,
      departments: C.DEFAULT_DEPARTMENTS.map((d) => Object.assign({}, d)),
      users: [createDefaultAdmin()],
      projects: [],
      tasks: [],
      notifications: []
    };
  }

  function loadState() {
    try {
      // Remove legacy demo data key if present
      localStorage.removeItem(LEGACY_STORAGE_KEY);
      const raw = localStorage.getItem(STORAGE_KEY) || localStorage.getItem(PREV_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && Array.isArray(parsed.users) && Array.isArray(parsed.tasks)) {
          const merged = Object.assign(createEmptyState(), parsed);
          if (!merged.users.length) {
            merged.users = [createDefaultAdmin()];
          }
          localStorage.removeItem(PREV_STORAGE_KEY);
          return merged;
        }
      }
    } catch (e) {
      console.warn("Could not read saved state, starting clean.", e);
    }
    return createEmptyState();
  }

  let state = loadState();

  function persist() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch (e) {
      console.warn("Could not persist state:", e);
    }
  }

  function emit() {
    persist();
    listeners.forEach((fn) => fn(state));
  }

  function subscribe(fn) {
    listeners.add(fn);
    return () => listeners.delete(fn);
  }

  // ===== Dynamic Entity Lookups =====
  function getDepartments() {
    return state.departments;
  }

  function getUsers() {
    return state.users;
  }

  function getProjects() {
    return state.projects;
  }

  function getUser(id) {
    return state.users.find((u) => u.id === id) || null;
  }

  function getDept(id) {
    if (id === "BLD") return { id: "BLD", name: "Ban lãnh đạo", color: "#f15a24", desc: "Điều hành chung toàn công ty" };
    return state.departments.find((d) => d.id === id) || { id: id || "?", name: id || "Chưa phân phòng", color: "#64748b" };
  }

  function getProject(id) {
    return state.projects.find((p) => p.id === id) || null;
  }

  // ===== Authentication & Account Management =====
  function hasAnyUsers() {
    return state.users.length > 0;
  }

  function currentUser() {
    if (!state.sessionUserId) return null;
    const u = getUser(state.sessionUserId);
    if (!u || u.status === "locked") return null;
    return u;
  }

  function isAdmin(user) {
    const u = user || currentUser();
    return !!u && (u.tier === 1 || u.isAdmin === true);
  }

  function normalizeUsername(val) {
    return String(val || "").trim().toLowerCase();
  }

  function createAccount(payload, options) {
    const opts = options || {};
    const name = String(payload.name || "").trim();
    const username = normalizeUsername(payload.username || payload.email);
    const password = String(payload.password || "");
    const deptId = payload.deptId || (payload.tier === 1 ? "BLD" : state.departments[0]?.id || "VH");
    const role = String(payload.role || "").trim() || (Number(payload.tier) === 1 ? "Ban lãnh đạo" : Number(payload.tier) === 2 ? "Trưởng bộ phận" : "Nhân viên thực hiện");
    const tier = Number(payload.tier) || 3;

    if (!name) return { ok: false, error: "Vui lòng nhập họ và tên." };
    if (!username || username.length < 3) return { ok: false, error: "Tên đăng nhập / email tối thiểu 3 ký tự." };
    if (/\s/.test(username)) return { ok: false, error: "Tên đăng nhập / email không được chứa khoảng trắng." };
    if (!password || password.length < 6) return { ok: false, error: "Mật khẩu phải có tối thiểu 6 ký tự." };
    if (state.users.some((u) => normalizeUsername(u.username) === username || normalizeUsername(u.email) === username)) {
      return { ok: false, error: "Tên đăng nhập / email này đã tồn tại." };
    }

    const salt = makeSalt();
    const color = C.AVATAR_COLORS[state.users.length % C.AVATAR_COLORS.length];
    const user = {
      id: "u_" + Date.now() + "_" + Math.floor(Math.random() * 1000),
      name,
      username,
      email: username.includes("@") ? username : `${username}@futahason.vn`,
      role,
      tier,
      isAdmin: tier === 1 || payload.isAdmin === true,
      deptId: tier === 1 && !payload.deptId ? "BLD" : deptId,
      initials: makeInitials(name),
      color,
      status: "active",
      passwordSalt: salt,
      passwordHash: hashPassword(password, salt),
      createdAt: new Date().toISOString()
    };

    state.users.push(user);
    if (opts.autoLogin) {
      state.sessionUserId = user.id;
    }
    emit();
    return { ok: true, user };
  }

  function login(usernameInput, passwordInput) {
    const uname = normalizeUsername(usernameInput);
    const pwd = String(passwordInput || "");
    if (!uname || !pwd) {
      return { ok: false, error: "Vui lòng nhập đầy đủ tên đăng nhập / email và mật khẩu." };
    }
    const user = state.users.find(
      (u) => normalizeUsername(u.username) === uname || normalizeUsername(u.email) === uname
    );
    if (!user) {
      return { ok: false, error: "Tài khoản không tồn tại trong hệ thống." };
    }
    if (user.status === "locked") {
      return { ok: false, error: "Tài khoản đã bị khóa. Vui lòng liên hệ Ban quản trị." };
    }
    const expected = hashPassword(pwd, user.passwordSalt);
    if (expected !== user.passwordHash) {
      return { ok: false, error: "Mật khẩu không chính xác." };
    }
    state.sessionUserId = user.id;
    emit();
    return { ok: true, user };
  }

  function logout() {
    state.sessionUserId = null;
    emit();
  }

  function updateAccount(userId, patch) {
    const idx = state.users.findIndex((u) => u.id === userId);
    if (idx === -1) return { ok: false, error: "Không tìm thấy tài khoản." };
    const prev = state.users[idx];
    const nextTier = patch.tier != null ? Number(patch.tier) : prev.tier;
    const nextName = patch.name != null ? String(patch.name).trim() : prev.name;
    if (!nextName) return { ok: false, error: "Họ và tên không được để trống." };

    state.users[idx] = Object.assign({}, prev, {
      name: nextName,
      initials: makeInitials(nextName),
      role: patch.role != null ? String(patch.role).trim() : prev.role,
      tier: nextTier,
      isAdmin: patch.isAdmin != null ? Boolean(patch.isAdmin) : nextTier === 1,
      deptId: patch.deptId != null ? patch.deptId : prev.deptId,
      status: patch.status != null ? patch.status : prev.status
    });
    emit();
    return { ok: true, user: state.users[idx] };
  }

  function changeOwnPassword(currentPassword, newPassword) {
    const u = currentUser();
    if (!u) return { ok: false, error: "Bạn chưa đăng nhập." };
    if (hashPassword(String(currentPassword || ""), u.passwordSalt) !== u.passwordHash) {
      return { ok: false, error: "Mật khẩu hiện tại không đúng." };
    }
    if (!newPassword || String(newPassword).length < 6) {
      return { ok: false, error: "Mật khẩu mới phải có tối thiểu 6 ký tự." };
    }
    const salt = makeSalt();
    const idx = state.users.findIndex((x) => x.id === u.id);
    state.users[idx] = Object.assign({}, u, {
      passwordSalt: salt,
      passwordHash: hashPassword(String(newPassword), salt)
    });
    emit();
    return { ok: true };
  }

  function adminResetPassword(userId, newPassword) {
    if (!isAdmin()) return { ok: false, error: "Chỉ quản trị viên mới có quyền đặt lại mật khẩu." };
    if (!newPassword || String(newPassword).length < 6) {
      return { ok: false, error: "Mật khẩu mới phải có tối thiểu 6 ký tự." };
    }
    const idx = state.users.findIndex((u) => u.id === userId);
    if (idx === -1) return { ok: false, error: "Không tìm thấy tài khoản." };
    const salt = makeSalt();
    state.users[idx] = Object.assign({}, state.users[idx], {
      passwordSalt: salt,
      passwordHash: hashPassword(String(newPassword), salt)
    });
    emit();
    return { ok: true };
  }

  function toggleAccountLock(userId) {
    const me = currentUser();
    if (!isAdmin(me)) return { ok: false, error: "Bạn không có quyền thực hiện thao tác này." };
    if (userId === me.id) return { ok: false, error: "Không thể tự khóa tài khoản đang đăng nhập." };
    const u = getUser(userId);
    if (!u) return { ok: false, error: "Không tìm thấy tài khoản." };
    return updateAccount(userId, { status: u.status === "locked" ? "active" : "locked" });
  }

  function deleteAccount(userId) {
    const me = currentUser();
    if (!isAdmin(me)) return { ok: false, error: "Bạn không có quyền xóa tài khoản." };
    if (userId === me.id) return { ok: false, error: "Không thể tự xóa tài khoản đang đăng nhập." };
    state.users = state.users.filter((u) => u.id !== userId);
    emit();
    return { ok: true };
  }

  function setAllowSelfRegister(flag) {
    state.allowSelfRegister = Boolean(flag);
    emit();
  }

  // ===== Department Management =====
  function addDepartment(payload) {
    const id = String(payload.id || "").trim().toUpperCase().replace(/[^A-Z0-9_-]/g, "");
    const name = String(payload.name || "").trim();
    if (!id || !name) return { ok: false, error: "Vui lòng nhập mã và tên phòng ban." };
    if (state.departments.some((d) => d.id === id)) return { ok: false, error: "Mã phòng ban đã tồn tại." };
    const color = payload.color || C.AVATAR_COLORS[state.departments.length % C.AVATAR_COLORS.length];
    state.departments.push({ id, name, color, desc: String(payload.desc || "").trim() });
    emit();
    return { ok: true };
  }

  function deleteDepartment(deptId) {
    if (!isAdmin()) return { ok: false, error: "Chỉ quản trị viên mới có quyền xóa phòng ban." };
    if (state.users.some((u) => u.deptId === deptId)) {
      return { ok: false, error: "Phòng ban đang có nhân sự, hãy chuyển nhân sự sang phòng khác trước." };
    }
    if (state.tasks.some((t) => t.deptId === deptId)) {
      return { ok: false, error: "Phòng ban đang có công việc liên kết." };
    }
    state.departments = state.departments.filter((d) => d.id !== deptId);
    emit();
    return { ok: true };
  }

  // ===== Project Management =====
  function addProject(payload) {
    const name = String(payload.name || "").trim();
    const code = String(payload.code || "").trim().toUpperCase();
    if (!name || !code) return { ok: false, error: "Vui lòng nhập mã và tên dự án." };
    const color = payload.color || C.AVATAR_COLORS[state.projects.length % C.AVATAR_COLORS.length];
    const proj = {
      id: "PRJ-" + String(Date.now()).slice(-5),
      code,
      name,
      ownerId: payload.ownerId || currentUser()?.id || "",
      color,
      targetDate: payload.targetDate || ""
    };
    state.projects.push(proj);
    emit();
    return { ok: true, project: proj };
  }

  function deleteProject(projectId) {
    if (!isAdmin()) return { ok: false, error: "Chỉ quản trị viên mới có quyền xóa dự án." };
    state.projects = state.projects.filter((p) => p.id !== projectId);
    state.tasks = state.tasks.map((t) => (t.projectId === projectId ? Object.assign({}, t, { projectId: "" }) : t));
    emit();
    return { ok: true };
  }

  function clearAllDataExceptAccounts() {
    if (!isAdmin()) return;
    state.tasks = [];
    state.projects = [];
    state.notifications = [];
    emit();
  }

  function factoryResetEverything() {
    state = createEmptyState();
    localStorage.removeItem(LEGACY_STORAGE_KEY);
    localStorage.removeItem(STORAGE_KEY);
    emit();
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

  // ===== Metrics =====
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
        if (!t.completedAt || !t.dueDate || t.completedAt <= t.dueDate) {
          completedOnTime++;
        }
      }
    });

    const denominator = completed + overdue;
    const onTimeRate = denominator > 0 ? Math.round((completedOnTime / denominator) * 100) : total === 0 ? 0 : 100;
    const completionRate = total > 0 ? Math.round((completed / total) * 100) : 0;
    const avgProgress = total > 0 ? Math.round(list.reduce((s, t) => s + (Number(t.progress) || 0), 0) / total) : 0;

    return {
      total,
      pendingConfirm,
      inProgress,
      pendingReview,
      completed,
      overdue,
      completedOnTime,
      onTimeRate,
      completionRate,
      avgProgress
    };
  }

  // ===== Notifications =====
  function pushNotification(notif) {
    state.notifications.unshift({
      id: "n_" + Date.now() + "_" + Math.floor(Math.random() * 1000),
      type: notif.type || "assign",
      title: notif.title,
      message: notif.message,
      taskId: notif.taskId || null,
      time: new Date().toISOString(),
      read: false
    });
    if (state.notifications.length > 60) {
      state.notifications = state.notifications.slice(0, 60);
    }
  }

  function markAllNotificationsRead() {
    state.notifications = state.notifications.map((n) => Object.assign({}, n, { read: true }));
    emit();
  }

  function markNotificationRead(id) {
    state.notifications = state.notifications.map((n) => (n.id === id ? Object.assign({}, n, { read: true }) : n));
    emit();
  }

  // ===== Tasks CRUD & Workflow =====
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
      history: [
        {
          text: `${u.name} đã tạo và giao việc cho ${getUser(payload.assigneeId || u.id)?.name || "nhân sự"}`,
          time: new Date().toISOString()
        }
      ],
      completedAt: null,
      delayCause: "",
      delayPlan: "",
      delayHandlingStatus: ""
    };
    state.tasks.unshift(task);
    pushNotification({
      type: "assign",
      title: `Giao việc mới: ${task.id}`,
      message: `${u.name} đã giao "${task.title}" cho ${getUser(task.assigneeId)?.name || "nhân sự"}.`,
      taskId: task.id
    });
    emit();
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
    return updated;
  }

  function deleteTask(id) {
    state.tasks = state.tasks.filter((t) => t.id !== id);
    emit();
  }

  function confirmTask(id) {
    const u = currentUser();
    const t = state.tasks.find((x) => x.id === id);
    if (!t || !u) return;
    updateTask(
      id,
      { status: "in_progress", progress: Math.max(t.progress || 0, 10) },
      `${u.name} đã xác nhận tiếp nhận nhiệm vụ và bắt đầu thực hiện`
    );
  }

  function updateProgress(id, progress, note) {
    const u = currentUser();
    const t = state.tasks.find((x) => x.id === id);
    if (!t || !u) return;
    const val = Math.max(0, Math.min(100, Number(progress) || 0));
    const comments = [...(t.comments || [])];
    if (note && note.trim()) {
      comments.push({
        id: "c_" + Date.now(),
        userId: u.id,
        text: `[Cập nhật ${val}%] ${note.trim()}`,
        time: new Date().toISOString(),
        type: "comment"
      });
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
      comments.push({
        id: "c_" + Date.now(),
        userId: u.id,
        text: `[Báo cáo hoàn thành] ${note.trim()}`,
        time: new Date().toISOString(),
        type: "comment"
      });
    }
    updateTask(
      id,
      { status: "pending_review", progress: 100, comments },
      `${u.name} đã hoàn thành và gửi yêu cầu nghiệm thu`
    );
    pushNotification({
      type: "review",
      title: `Chờ nghiệm thu: ${t.id}`,
      message: `${u.name} đề nghị nghiệm thu nhiệm vụ "${t.title}".`,
      taskId: t.id
    });
    emit();
  }

  function approveTask(id, note) {
    const u = currentUser();
    const t = state.tasks.find((x) => x.id === id);
    if (!t || !u) return;
    const comments = [...(t.comments || [])];
    if (note && note.trim()) {
      comments.push({
        id: "c_" + Date.now(),
        userId: u.id,
        text: `[Nghiệm thu đạt] ${note.trim()}`,
        time: new Date().toISOString(),
        type: "directive"
      });
    }
    updateTask(
      id,
      { status: "completed", progress: 100, completedAt: todayStr(), comments },
      `${u.name} đã nghiệm thu hoàn thành công việc`
    );
    pushNotification({
      type: "done",
      title: `Hoàn thành: ${t.id}`,
      message: `${u.name} đã nghiệm thu đạt "${t.title}".`,
      taskId: t.id
    });
    emit();
  }

  function returnTaskForRevision(id, reason) {
    const u = currentUser();
    const t = state.tasks.find((x) => x.id === id);
    if (!t || !u) return;
    const comments = [...(t.comments || [])];
    comments.push({
      id: "c_" + Date.now(),
      userId: u.id,
      text: `[Yêu cầu bổ sung] ${reason || "Đề nghị rà soát và hoàn thiện lại kết quả đầu ra."}`,
      time: new Date().toISOString(),
      type: "directive"
    });
    updateTask(
      id,
      { status: "in_progress", progress: Math.min(t.progress || 85, 85), comments },
      `${u.name} yêu cầu bổ sung, trả lại trạng thái Đang thực hiện`
    );
    pushNotification({
      type: "review",
      title: `Yêu cầu bổ sung: ${t.id}`,
      message: `${u.name} trả lại nhiệm vụ "${t.title}" để hoàn thiện thêm.`,
      taskId: t.id
    });
    emit();
  }

  function requestUpdate(id, message) {
    const u = currentUser();
    const t = state.tasks.find((x) => x.id === id);
    if (!t || !u) return;
    const comments = [...(t.comments || [])];
    comments.push({
      id: "c_" + Date.now(),
      userId: u.id,
      text: `[Yêu cầu cập nhật] ${message || "Vui lòng báo cáo ngay tình hình thực hiện và các vướng mắc."}`,
      time: new Date().toISOString(),
      type: "directive"
    });
    updateTask(id, { comments }, `${u.name} gửi yêu cầu báo cáo tiến độ`);
    pushNotification({
      type: "overdue",
      title: `Nhắc tiến độ: ${t.id}`,
      message: `${u.name} yêu cầu cập nhật tiến độ cho "${t.title}".`,
      taskId: t.id
    });
    emit();
  }

  function sendComment(id, text, type) {
    const u = currentUser();
    const t = state.tasks.find((x) => x.id === id);
    if (!t || !u || !text.trim()) return;
    const comments = [
      ...(t.comments || []),
      {
        id: "c_" + Date.now(),
        userId: u.id,
        text: text.trim(),
        time: new Date().toISOString(),
        type: type || (u.tier === 1 ? "directive" : "comment")
      }
    ];
    updateTask(id, { comments });
    pushNotification({
      type: "chat",
      title: `${type === "directive" ? "Chỉ đạo mới" : "Trao đổi mới"}: ${t.id}`,
      message: `${u.name}: ${text.trim().slice(0, 90)}`,
      taskId: t.id
    });
    emit();
  }

  function addAttachment(id, attachment) {
    const u = currentUser();
    const t = state.tasks.find((x) => x.id === id);
    if (!t || !u) return;
    const atts = [
      ...(t.attachments || []),
      Object.assign({ id: "a_" + Date.now(), addedBy: u.name, addedAt: todayStr() }, attachment)
    ];
    updateTask(id, { attachments: atts }, `${u.name} đính kèm tệp "${attachment.name}"`);
  }

  function saveDelayInfo(id, delayCause, delayHandlingStatus, delayPlan) {
    const u = currentUser();
    if (!u) return;
    updateTask(
      id,
      { delayCause, delayHandlingStatus, delayPlan },
      `${u.name} cập nhật nguyên nhân quá hạn: ${delayCause || "Chưa phân loại"} (${delayHandlingStatus})`
    );
  }

  function sendOverdueAlert(id) {
    const u = currentUser();
    const t = state.tasks.find((x) => x.id === id);
    if (!t || !u) return;
    const overdueDays = Math.abs(diffDaysFromToday(t.dueDate));
    const assignee = getUser(t.assigneeId)?.name || "Nhân sự";
    pushNotification({
      type: "overdue",
      title: `Cảnh báo quá hạn khẩn: ${t.id}`,
      message: `Đã gửi cảnh báo tới ${assignee}, Trưởng phòng ${getDept(t.deptId).name} và BLĐ (${overdueDays} ngày trễ).`,
      taskId: t.id
    });
    updateTask(id, {}, `${u.name} kích hoạt cảnh báo quá hạn đến người thực hiện & quản lý liên quan`);
  }

  window.FUTA = window.FUTA || {};
  window.FUTA.store = {
    getState: () => state,
    subscribe,
    todayStr,
    formatDate,
    formatDateTime,
    diffDaysFromToday,
    isTaskOverdue,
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
    createAccount,
    login,
    logout,
    updateAccount,
    changeOwnPassword,
    adminResetPassword,
    toggleAccountLock,
    deleteAccount,
    setAllowSelfRegister,
    addDepartment,
    deleteDepartment,
    addProject,
    deleteProject,
    clearAllDataExceptAccounts,
    factoryResetEverything,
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
    addAttachment,
    saveDelayInfo,
    sendOverdueAlert,
    markAllNotificationsRead,
    markNotificationRead
  };
})();
