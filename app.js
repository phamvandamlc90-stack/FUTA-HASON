(function () {
  const S = window.FUTA.store;
  const UI = window.FUTA.ui;
  const V = window.FUTA.views;
  const M = window.FUTA.modals;
  const icon = window.FUTA.icon;

  const uiState = {
    activeView: "dashboard",
    authTab: "login",
    authError: "",
    taskViewMode: "list",
    myTaskTab: "assigned",
    taskFilters: {
      status: "all",
      dept: "all",
      project: "all",
      priority: "all",
      search: "",
      sort: "due_asc"
    },
    reportFilters: {
      dept: "all",
      user: "all",
      project: "all",
      status: "all",
      dateFrom: "",
      dateTo: ""
    },
    activeChatTaskId: null,
    drawerTaskId: null,
    drawerTab: "overview",
    notifOpen: false,
    modalType: null,
    modalEditId: null
  };

  const VIEW_META = {
    notices: { title:"Văn bản thông báo", subtitle:"Thông báo và tài liệu theo bộ phận" },
    dashboard: {
      title: "Tổng quan điều hành",
      subtitle: "Giám sát toàn diện các phòng ban và tiến độ công việc theo thời gian thực"
    },
    tasks: {
      title: "Quản lý & giao việc",
      subtitle: "Tạo nhiệm vụ, phân công trách nhiệm, theo dõi trạng thái và tiến độ"
    },
    mytasks: {
      title: "Công việc cá nhân & nhóm",
      subtitle: "Xác nhận tiếp nhận, cập nhật tiến độ, báo cáo kết quả và theo dõi nhóm"
    },
    overdue: {
      title: "Quản lý công việc quá hạn",
      subtitle: "Tự động cảnh báo, thống kê nguyên nhân chậm tiến độ và tình trạng xử lý"
    },
    chat: {
      title: "Chat & trao đổi nội bộ",
      subtitle: "Trao đổi, phối hợp và lưu vết chỉ đạo gắn trực tiếp với từng công việc"
    },
    direct: {
      title: "Thành viên & chat 1-1",
      subtitle: "Xem trạng thái hoạt động và nhắn tin riêng với thành viên"
    },
    groups: {
      title: "Chat nhóm công việc",
      subtitle: "Tạo nhóm, trao đổi và phối hợp theo từng công việc"
    },
    reports: {
      title: "Báo cáo & thống kê",
      subtitle: "Phân tích hiệu suất theo cá nhân, phòng ban, dự án và tỷ lệ đúng hạn"
    },
    executive: {
      title: "Điều hành & KPI",
      subtitle: "KPI, nhật ký chỉ đạo, cảnh báo và tổng hợp báo cáo"
    },
    recurring: {
      title: "Việc định kỳ",
      subtitle: "Theo dõi lịch giao việc và nhắc hạn hàng tháng"
    },
    users: {
      title: "Tài khoản & phân quyền",
      subtitle: "Tạo tài khoản, đặt lại mật khẩu, khóa/mở khóa và quản lý phân quyền 3 cấp"
    },
    org: {
      title: "Phòng ban, dự án & quản trị",
      subtitle: "Mô hình quản trị 3 cấp, danh mục phòng ban, dự án và lộ trình triển khai"
    }
  };

  function showToast(msg, type) {
    const host = document.getElementById("toastContainer");
    if (!host) return;
    const el = document.createElement("div");
    el.className = `toast ${type || "success"}`;
    el.innerHTML = `${icon(type === "error" ? "alert" : type === "warn" ? "alert" : "checkCircle", 16)}<span>${UI.esc(msg)}</span>`;
    host.appendChild(el);
    setTimeout(() => {
      el.style.opacity = "0";
      el.style.transform = "translateY(8px)";
      el.style.transition = "all 0.2s ease";
      setTimeout(() => el.remove(), 220);
    }, 3400);
  }

  // ===== Authentication Screen =====
  function renderAuthScreen() {
    const authEl = document.getElementById("authScreen");
    const appEl = document.getElementById("app");
    const st = S.getState();
    const user = S.currentUser();

    if (st.loading) {
      appEl.classList.add("hidden");
      authEl.classList.remove("hidden");
      authEl.innerHTML = `
        <div style="text-align:center;color:#fff;padding:40px">
          <div style="width:48px;height:48px;border:4px solid rgba(255,255,255,0.2);border-top-color:#f15a24;border-radius:99px;margin:0 auto 16px;animation:spin 0.8s linear infinite"></div>
          <div style="font-size:17px;font-weight:700">Đang kết nối hệ thống FUTA Hà Sơn...</div>
          <div style="font-size:12.5px;color:#94a3b8;margin-top:6px">Đang đồng bộ dữ liệu đám mây</div>
        </div>
        <style>@keyframes spin{to{transform:rotate(360deg)}}</style>
      `;
      return false;
    }

    if (user) {
      authEl.classList.add("hidden");
      appEl.classList.remove("hidden");
      return true;
    }

    appEl.classList.add("hidden");
    authEl.classList.remove("hidden");

    const allowSelfReg = st.allowSelfRegister !== false;
    const departments = S.getDepartments();
    const tab = uiState.authTab === "register" && allowSelfReg ? "register" : "login";
    const errMsg = uiState.authError || st.cloudError;

    const formHtml = `
        <div style="margin-bottom:16px">
          <h3 style="margin:0 0 4px;font-size:21px;font-weight:800;color:var(--navy)">${tab === "login" ? "Đăng nhập tài khoản" : "Đăng ký tài khoản"}</h3>
          <p class="text-sm muted" style="margin:0">${tab === "login" ? "Nhập tên đăng nhập/email và mật khẩu để truy cập hệ thống." : "Tạo tài khoản nhân viên mới để tham gia xử lý công việc."}</p>
        </div>

        <div class="auth-tabs">
          <button type="button" class="auth-tab ${tab === "login" ? "active" : ""}" data-action="auth-tab" data-tab="login">Đăng nhập</button>
          ${allowSelfReg ? `<button type="button" class="auth-tab ${tab === "register" ? "active" : ""}" data-action="auth-tab" data-tab="register">Đăng ký tài khoản</button>` : ""}
        </div>

        ${errMsg ? `<div class="auth-error">${UI.esc(errMsg)}</div>` : ""}

        ${
          tab === "login"
            ? `
              <form data-action="auth-login">
                <div class="form-grid" style="grid-template-columns:1fr;gap:13px">
                  <div class="form-group">
                    <label class="form-label">Tên đăng nhập / Email <span class="req">*</span></label>
                    <input name="username" class="input" required placeholder="Nhập tên đăng nhập hoặc email..." autocomplete="username" />
                  </div>
                  <div class="form-group">
                    <label class="form-label">Mật khẩu <span class="req">*</span></label>
                    <input type="password" name="password" class="input" required placeholder="Nhập mật khẩu..." autocomplete="current-password" />
                  </div>
                  <button type="submit" class="btn btn-primary" style="width:100%;padding:11px;font-size:14px;margin-top:4px">
                    ${icon("lock", 15)} Đăng nhập
                  </button>
                </div>
              </form>
            `
            : `
              <form data-action="auth-register">
                <div class="form-grid" style="grid-template-columns:1fr;gap:11px">
                  <div class="form-group">
                    <label class="form-label">Họ và tên <span class="req">*</span></label>
                    <input name="name" class="input" required placeholder="Nhập họ và tên..." />
                  </div>
                  <div class="form-group"><label class="form-label">Số điện thoại</label><input type="tel" name="phone" class="input" maxlength="30" placeholder="Nhập số điện thoại" /></div>
                  <div class="form-group">
                    <label class="form-label">Tên đăng nhập / Email <span class="req">*</span></label>
                    <input name="username" class="input" required placeholder="an.nv hoặc an.nv@futahason.vn" autocomplete="username" />
                  </div>
                  <div class="form-grid" style="gap:10px">
                    <div class="form-group">
                      <label class="form-label">Phòng ban</label>
                      <select name="deptId" class="select">
                        ${departments.map((d) => `<option value="${d.id}">${UI.esc(d.name)}</option>`).join("")}
                      </select>
                    </div>
                    <div class="form-group">
                      <label class="form-label">Chức danh</label>
                      <input name="role" class="input" placeholder="Chuyên viên..." />
                    </div>
                  </div>
                  <div class="form-grid" style="gap:10px">
                    <div class="form-group">
                      <label class="form-label">Mật khẩu <span class="req">*</span></label>
                      <input type="password" name="password" class="input" required minlength="6" placeholder="Tối thiểu 6 ký tự" autocomplete="new-password" />
                    </div>
                    <div class="form-group">
                      <label class="form-label">Nhập lại mật khẩu <span class="req">*</span></label>
                      <input type="password" name="confirmPassword" class="input" required minlength="6" autocomplete="new-password" />
                    </div>
                  </div>
                  <button type="submit" class="btn btn-primary" style="width:100%;padding:11px;font-size:14px;margin-top:4px">
                    ${icon("userPlus", 15)} Tạo tài khoản mới
                  </button>
                </div>
              </form>
            `
        }
      `;

    authEl.innerHTML = `
      <div class="auth-card">
        <div class="auth-hero">
          <div>
            <div class="inline-flex" style="gap:12px">
              <img class="auth-brand-logo" src="logo.png" alt="FUTA Hà Sơn" />
              <div>
                <div style="font-size:19px;font-weight:800;letter-spacing:0.4px">FUTA HÀ SƠN</div>
                <div style="font-size:12px;color:#94a3b8">Hệ thống Điều hành Công việc</div>
              </div>
            </div>

            <h2>Quản trị &amp; Điều hành Công việc Tập trung</h2>
            <p>Số hóa toàn bộ quy trình giao việc, theo dõi tiến độ thời gian thực, cảnh báo quá hạn và đánh giá hiệu quả theo mô hình 3 cấp.</p>
          </div>

          <div class="auth-feature-list">
            <div class="auth-feature-item"><span class="auth-feature-dot">${icon("check", 13)}</span>Phân quyền 3 cấp: Ban lãnh đạo – Trưởng phòng – Nhân viên</div>
            <div class="auth-feature-item"><span class="auth-feature-dot">${icon("check", 13)}</span>Tự động phát hiện và cảnh báo công việc quá hạn</div>
            <div class="auth-feature-item"><span class="auth-feature-dot">${icon("check", 13)}</span>Trao đổi nội bộ, chỉ đạo &amp; lưu vết trên từng nhiệm vụ</div>
            <div class="auth-feature-item"><span class="auth-feature-dot">${icon("check", 13)}</span>Báo cáo tổng hợp &amp; xuất Excel/CSV nhanh chóng</div>
          </div>
        </div>

        <div class="auth-form-pane">
          ${formHtml}
          <div class="auth-note">
            <strong>Đồng bộ trực tuyến:</strong> Tài khoản, mật khẩu và toàn bộ công việc được lưu bảo mật trên máy chủ <strong>Supabase PostgreSQL</strong> (mã hóa bcrypt). Mọi nhân viên dùng chung 1 hệ thống trên máy tính và điện thoại.
          </div>
        </div>
      </div>
    `;

    return false;
  }

  function renderRoleCard() {
    const user = S.currentUser();
    if (!user) return;
    const tierName = user.tier === 1 ? "Cấp 1 · Quản trị" : user.tier === 2 ? "Cấp 2 · Trưởng phòng" : "Cấp 3 · Nhân viên";

    document.getElementById("roleCard").innerHTML = `
      ${window.FUTA.chatProfile.avatar(user.id)}
      <button type="button" class="top-profile-name" data-chat-profile="${UI.esc(user.id)}" title="Xem hồ sơ cá nhân">
        <strong>${UI.esc(user.name)}</strong>
        <small>${UI.esc(tierName)}</small>
      </button>
    `;
  }

  function renderSidebarNav() {
    const user = S.currentUser();
    if (!user) return;
    const scoped = S.getScopedTasks(user);
    const m = S.computeMetrics(scoped);
    const myCount = S.getState().tasks.filter((t) => t.assigneeId === user.id && t.status !== "completed").length;

    const items = [
      { section: "ĐIỀU HÀNH CHÍNH" },
      { id: "dashboard", label: "Dashboard tổng quan", icon: "dashboard" },
      { id: "tasks", label: "Quản lý & giao việc", icon: "tasks", badge: m.total },
      { id: "mytasks", label: "Việc cá nhân & nhóm", icon: "myTasks", badge: myCount > 0 ? myCount : null, badgeClass: "warn" },
      { section: "GIÁM SÁT & PHỐI HỢP" },
      { id: "overdue", label: "Công việc quá hạn", icon: "alert", badge: m.overdue > 0 ? m.overdue : null, badgeClass: "danger" },
      { id: "recurring", label: "Việc định kỳ", icon: "history" },
      { id: "notices", label: "Văn bản thông báo", icon: "fileText" },
      { id: "chat", label: "Chat & trao đổi nội bộ", icon: "chat" },
      { id: "direct", label: "Thành viên & chat 1-1", icon: "users", badge: window.FUTA.chatUnread?.directCount() || null, badgeClass: "warn" },
      { id: "groups", label: "Chat nhóm công việc", icon: "chat", badge: window.FUTA.chatUnread?.groupCount() || null, badgeClass: "warn" },
      { section: "PHÂN TÍCH & QUẢN TRỊ" },
      { id: "reports", label: "Báo cáo & thống kê", icon: "chart" },
      { id: "executive", label: "Điều hành & KPI", icon: "chart" },
      { id: "users", label: "Tài khoản & mật khẩu", icon: "users", badge: S.getUsers().length },
      { id: "org", label: "Phòng ban & dự án", icon: "org" }
    ];

    document.getElementById("sidebarNav").innerHTML = items
      .map((it) => {
        if (it.section) return `<div class="nav-section-label">${UI.esc(it.section)}</div>`;
        return `
          <button class="nav-item ${uiState.activeView === it.id ? "active" : ""}" data-action="go-view" data-view="${it.id}" title="${UI.esc(it.label)}" aria-label="${UI.esc(it.label)}">
            <span class="nav-icon">${icon(it.icon, 18)}</span>
            <span>${UI.esc(it.label)}</span>
            ${it.badge != null ? `<span class="nav-badge ${it.badgeClass || ""}">${it.badge}</span>` : ""}
          </button>
        `;
      })
      .join("");
  }

  function renderOverdueAlertBar() {
    const bar = document.getElementById("overdueAlertBar");
    const tasks = S.getScopedTasks(S.currentUser());
    const overdueCount = tasks.filter((t) => S.isTaskOverdue(t)).length;
    if (overdueCount === 0 || uiState.activeView === "overdue") {
      bar.classList.add("hidden");
      return;
    }
    bar.classList.remove("hidden");
    bar.innerHTML = `
      <div class="overdue-alert-content">
        ${icon("alert", 16)}
        <span>Hệ thống phát hiện <strong>${overdueCount} công việc đã quá hạn</strong> chưa hoàn thành cần đôn đốc và cập nhật nguyên nhân xử lý.</span>
      </div>
      <button class="btn btn-xs btn-danger" data-action="go-view" data-view="overdue">Xử lý ngay ${icon("arrowRight", 13)}</button>
    `;
  }

  function renderNotifications() {
    const notifs = S.getState().notifications;
    const directUnread = window.FUTA.chatUnread?.direct() || [];
    const groupUnread = window.FUTA.chatUnread?.groups() || [];
    const unread = notifs.filter((n) => !n.read).length + (window.FUTA.chatUnread?.directCount() || 0) + (window.FUTA.chatUnread?.groupCount() || 0);
    document.title = (unread ? '(' + unread + ') ' : '') + 'TeamWork · FUTA HÀ SƠN';
    const chatNotifs = [
      ...directUnread.map(n => ({ ...n, kind:'direct' })),
      ...groupUnread.map(n => ({ ...n, kind:'group' }))
    ].sort((a,b) => (Date.parse(b.latestAt) || 0) - (Date.parse(a.latestAt) || 0));
    const badge = document.getElementById("notifBadge");
    if (unread > 0) {
      badge.textContent = unread > 99 ? "99+" : unread;
      badge.classList.remove("hidden");
    } else {
      badge.classList.add("hidden");
    }

    const panel = document.getElementById("notifPanel");
    if (!uiState.notifOpen) {
      panel.classList.add("hidden");
      return;
    }
    panel.classList.remove("hidden");
    panel.innerHTML = `
      <div style="padding:12px 15px;border-bottom:1px solid var(--border);display:flex;align-items:center;justify-content:space-between;background:var(--surface-alt)">
        <strong style="color:var(--navy)">Thông báo &amp; Cảnh báo (${unread} mới)</strong>
        <button class="btn btn-xs btn-ghost" data-action="mark-all-read">Đánh dấu đã đọc</button>
      </div>
      <div class="notif-list">
        ${chatNotifs.map(n => `<div class="notif-item unread" ${n.kind === 'direct' ? `data-action="open-direct-notif" data-peer="${UI.esc(n.peerId)}"` : `data-action="open-group-notif" data-group="${n.groupId}"`}><span class="notif-type-icon">${icon("chat", 16)}</span><div><strong>${n.kind === 'direct' ? 'Chat 1-1 · ' + UI.esc(S.getUser(n.peerId)?.name || n.peerId) : 'Nhóm · ' + UI.esc(n.name)}</strong><div class="text-xs muted">${UI.esc(n.preview || 'Tin nhắn mới')} · ${n.count} chưa đọc</div></div></div>`).join("")}
        ${
          notifs.length
            ? notifs
                .map((n) => {
                  const ic =
                    n.type === "overdue" ? "alert" : n.type === "review" ? "checkCircle" : n.type === "chat" ? "chat" : n.type === "done" ? "award" : "tasks";
                  return `
                    <div class="notif-item ${n.read ? "" : "unread"}" data-action="open-notif" data-notif-id="${UI.esc(n.id)}" data-task-id="${UI.esc(n.taskId || "")}">
                      <span class="notif-type-icon notif-type-${n.type}">${icon(ic, 16)}</span>
                      <div style="min-width:0">
                        <div style="font-weight:700;font-size:12.5px;color:var(--navy)">${UI.esc(n.title)}</div>
                        <div class="text-xs muted" style="margin:2px 0">${UI.esc(n.message)}</div>
                        <div class="text-xs muted">${S.formatDateTime(n.time)}</div>
                      </div>
                    </div>
                  `;
                })
                .join("")
            : directUnread.length || groupUnread.length ? "" : `<div class="empty-state">Chưa có thông báo mới</div>`
        }
      </div>
    `;
  }

  function renderDrawer() {
    const drawer = document.getElementById("taskDrawer");
    const backdrop = document.getElementById("taskDrawerBackdrop");
    if (!uiState.drawerTaskId) {
      drawer.classList.add("hidden");
      backdrop.classList.add("hidden");
      return;
    }
    const exists = S.getState().tasks.some((t) => t.id === uiState.drawerTaskId);
    if (!exists) {
      uiState.drawerTaskId = null;
      drawer.classList.add("hidden");
      backdrop.classList.add("hidden");
      return;
    }
    const sameChat = uiState.drawerTab === 'chat' && drawer.dataset.taskId === uiState.drawerTaskId && drawer.dataset.tab === 'chat' && drawer.querySelector('[data-action="send-drawer-chat"]');
    const template = document.createElement('template');
    template.innerHTML = M.renderTaskDrawer(uiState.drawerTaskId, uiState.drawerTab);
    if (sameChat) {
      const current = drawer.querySelector('.chat-messages'), next = template.content.querySelector('.chat-messages');
      if (current && next && current.innerHTML !== next.innerHTML) {
        const body = drawer.querySelector('.drawer-body');
        const bottom = body.scrollHeight - body.scrollTop - body.clientHeight < 60, top = body.scrollTop;
        current.innerHTML = next.innerHTML;
        body.scrollTop = bottom ? body.scrollHeight : top;
      }
      const oldCount = drawer.querySelector('[data-tab="chat"]'), newCount = template.content.querySelector('[data-tab="chat"]');
      if (oldCount && newCount && oldCount.innerHTML !== newCount.innerHTML) oldCount.innerHTML = newCount.innerHTML;
    } else drawer.replaceChildren(template.content);
    drawer.dataset.taskId = uiState.drawerTaskId; drawer.dataset.tab = uiState.drawerTab;

    drawer.classList.remove("hidden");
    backdrop.classList.remove("hidden");
  }

  function renderModal() {
    const container = document.getElementById("modalContainer");
    const backdrop = document.getElementById("modalBackdrop");
    if (!uiState.modalType) {
      container.classList.add("hidden");
      container.classList.remove("modal-sm");
      backdrop.classList.add("hidden");
      return;
    }
    container.classList.remove("modal-sm");
    if (uiState.modalType === "task-form") {
      container.innerHTML = M.renderTaskFormModal(uiState.modalEditId);
    } else if (uiState.modalType === "user-form") {
      container.innerHTML = M.renderUserFormModal(uiState.modalEditId);
    } else if (uiState.modalType === "change-pwd") {
      container.classList.add("modal-sm");
      container.innerHTML = M.renderChangePasswordModal();
    } else if (uiState.modalType === "reset-pwd") {
      container.classList.add("modal-sm");
      container.innerHTML = M.renderResetPasswordModal(uiState.modalEditId);
    } else if (uiState.modalType === "project-form") {
      container.classList.add("modal-sm");
      container.innerHTML = M.renderProjectFormModal(uiState.modalEditId);
    } else if (uiState.modalType === "dept-form") {
      container.classList.add("modal-sm");
      container.innerHTML = M.renderDeptFormModal(uiState.modalEditId);
    } else if (uiState.modalType === "roadmap") {
      container.innerHTML = M.renderRoadmapModal();
    }
    container.classList.remove("hidden");
    backdrop.classList.remove("hidden");
  }

  function renderMain() {
    const meta = VIEW_META[uiState.activeView] || VIEW_META.dashboard;
    document.getElementById("pageTitle").textContent = meta.title;
    document.getElementById("pageSubtitle").textContent = meta.subtitle;

    const main = document.getElementById("mainContent");
    if (uiState.activeView === "notices") {
      if (!main.querySelector("#noticePanel")) window.FUTA.notices.mount(main);
      return;
    }
    if (uiState.activeView === "groups") {
      if (!main.querySelector("#groupChat")) {
        main.innerHTML = window.FUTA.groupChat.render();
        window.FUTA.groupChat.mount();
      }
      return;
    }
    if (uiState.activeView === "direct") {
      if (!main.querySelector("#directChat")) {
        main.innerHTML = window.FUTA.direct.render();
        window.FUTA.direct.mount();
      }
      return;
    }
    if (uiState.activeView === "dashboard") main.innerHTML = V.renderDashboard(uiState);
    else if (uiState.activeView === "recurring") {
      if (!main.querySelector('#recurringPanel')) {
        main.innerHTML = window.FUTA.recurring.render();
        window.FUTA.recurring.mount();
      }
    }
    else if (uiState.activeView === "executive") {
      if (!main.querySelector('#execDirective')?.contains(document.activeElement)) main.innerHTML = window.FUTA.executive.render();
    }
    else if (uiState.activeView === "tasks") main.innerHTML = V.renderTasks(uiState);
    else if (uiState.activeView === "mytasks") main.innerHTML = V.renderMyTasks(uiState);
    else if (uiState.activeView === "overdue") main.innerHTML = V.renderOverdue(uiState);
    else if (uiState.activeView === "chat") {
      window.FUTA.taskChat.render(main, uiState, V);
    } else if (uiState.activeView === "reports") {
      const focused=document.activeElement?.id === 'reportTitle', start=focused?document.activeElement.selectionStart:0, end=focused?document.activeElement.selectionEnd:0;
      main.innerHTML=V.renderReports(uiState);
      if(focused) { const input=main.querySelector('#reportTitle'); input?.focus(); input?.setSelectionRange(start,end); }
    }
    else if (uiState.activeView === "users") {
      const focused = document.activeElement?.id === 'accountSearch';
      const start = focused ? document.activeElement.selectionStart : null, end = focused ? document.activeElement.selectionEnd : null;
      main.innerHTML = V.renderUsers(uiState);
      if (focused) { const input = main.querySelector('#accountSearch'); input?.focus(); try { input?.setSelectionRange(start,end); } catch (_) {} }
    }
    else if (uiState.activeView === "org") main.innerHTML = V.renderOrg(uiState);
  }

  function renderAll() {
    const authed = renderAuthScreen();
    if (!authed) return;
    renderRoleCard();
    renderSidebarNav();
    renderOverdueAlertBar();
    renderMain();
    renderNotifications();
    renderDrawer();
    // Background sync must not replace an open form and discard its draft.
    const modal = document.getElementById("modalContainer");
    if (!uiState.modalType || modal.classList.contains("hidden")) renderModal();
  }

  function closeMobileSidebar() {
    document.getElementById("sidebar").classList.remove("open");
    document.getElementById("sidebarBackdrop").classList.remove("open");
  }

  function navigate(view) {
    uiState.activeView = view;
    if (view === "org") S.loadOrgManagers(true);
    uiState.notifOpen = false;
    closeMobileSidebar();
    renderAll();
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  function openTask(taskId, tab) {
    uiState.drawerTaskId = taskId;
    uiState.drawerTab = tab || "overview";
    uiState.notifOpen = false;
    renderDrawer();
    renderNotifications();
  }

  function hydrateStaticIcons() {
    document.getElementById("sidebarCloseBtn").innerHTML = icon("close", 18);
    document.getElementById("mobileMenuBtn").innerHTML = `${icon("menu", 19)}<span class="sidebar-toggle-label">${document.body.classList.contains("sidebar-collapsed") ? "Mở rộng" : "Thu gọn"}</span>`;
    document.getElementById("globalSearchIcon").innerHTML = icon("search", 15);
    document.getElementById("syncIcon").innerHTML = icon("refresh", 17);
    document.getElementById("notifIcon").innerHTML = icon("bell", 18);
    document.getElementById("quickCreateIcon").innerHTML = icon("plus", 15);
    document.getElementById("roadmapIcon").innerHTML = icon("roadmap", 16);
    document.getElementById("changePwdIcon").innerHTML = icon("key", 16);
    document.getElementById("logoutIcon").innerHTML = icon("logout", 16);
  }

  // Click Event Delegation
  document.addEventListener("click", async (e) => {
    const actionEl = e.target.closest("[data-action]");

    if (uiState.notifOpen && !e.target.closest("#notifPanel") && !e.target.closest("#notifBtn")) {
      uiState.notifOpen = false;
      renderNotifications();
    }

    if (!actionEl) return;
    const action = actionEl.dataset.action;

    if (action === "auth-tab") {
      uiState.authTab = actionEl.dataset.tab;
      uiState.authError = "";
      renderAuthScreen();
    } else if (action === "go-view") {
      navigate(actionEl.dataset.view);
    } else if (action === "go-tasks-status") {
      uiState.taskFilters.status = actionEl.dataset.status || "all";
      navigate("tasks");
    } else if (action === "filter-dept") {
      uiState.taskFilters.dept = actionEl.dataset.dept || "all";
      uiState.taskFilters.status = "all";
      navigate("tasks");
    } else if (action === "filter-project") {
      uiState.taskFilters.project = actionEl.dataset.project || "all";
      uiState.taskFilters.status = "all";
      navigate("tasks");
    } else if (action === "task-status-pill") {
      uiState.taskFilters.status = actionEl.dataset.status;
      renderMain();
    } else if (action === "task-mode") {
      uiState.taskViewMode = actionEl.dataset.mode;
      renderMain();
    } else if (action === "reset-task-filters") {
      uiState.taskFilters = { status: "all", dept: "all", project: "all", priority: "all", search: "", sort: "due_asc" };
      document.getElementById("globalSearchInput").value = "";
      renderMain();
    } else if (action === "my-task-tab") {
      uiState.myTaskTab = actionEl.dataset.tab;
      renderMain();
    } else if (action === "open-task") {
      e.stopPropagation();
      openTask(actionEl.dataset.taskId, "overview");
    } else if (action === "close-drawer") {
      uiState.drawerTaskId = null;
      renderDrawer();
    } else if (action === "drawer-tab") {
      uiState.drawerTab = actionEl.dataset.tab;
      renderDrawer();
    } else if (action === "open-create-modal") {
      uiState.modalType = "task-form";
      uiState.modalEditId = null;
      renderModal();
    } else if (action === "open-edit-modal") {
      uiState.modalType = "task-form";
      uiState.modalEditId = actionEl.dataset.taskId;
      renderModal();
    } else if (action === "open-create-user") {
      uiState.modalType = "user-form";
      uiState.modalEditId = null;
      renderModal();
    } else if (action === "open-edit-user") {
      uiState.modalType = "user-form";
      uiState.modalEditId = actionEl.dataset.userId;
      renderModal();
    } else if (action === "open-reset-pwd") {
      uiState.modalType = "reset-pwd";
      uiState.modalEditId = actionEl.dataset.userId;
      renderModal();
    } else if (action === "open-change-password") {
      uiState.modalType = "change-pwd";
      renderModal();
    } else if (action === "open-edit-project" || action === "open-edit-dept") {
      uiState.modalType = action === "open-edit-project" ? "project-form" : "dept-form";
      uiState.modalEditId = action === "open-edit-project" ? actionEl.dataset.projectId : actionEl.dataset.deptId;
      renderModal();
    } else if (action === "open-create-project") {
      uiState.modalEditId = null;
      uiState.modalType = "project-form";
      renderModal();
    } else if (action === "open-create-dept") {
      uiState.modalEditId = null;
      uiState.modalType = "dept-form";
      renderModal();
    } else if (action === "close-modal") {
      uiState.modalType = null;
      uiState.modalEditId = null;
      renderModal();
    } else if (action === "toggle-lock-user") {
      const res = await S.toggleAccountLock(actionEl.dataset.userId);
      showToast(res.ok ? "Đã cập nhật trạng thái tài khoản!" : res.error, res.ok ? "success" : "error");
    } else if (action === "delete-user") {
      if (confirm("Bạn có chắc chắn muốn xóa tài khoản này?")) {
        const res = await S.deleteAccount(actionEl.dataset.userId);
        showToast(res.ok ? "Đã xóa tài khoản!" : res.error, res.ok ? "warn" : "error");
      }
    } else if (action === "delete-project") {
      if (confirm("Xóa dự án này? Các công việc liên quan sẽ được giữ lại (không gắn dự án).")) {
        const res = await S.deleteProject(actionEl.dataset.projectId);
        showToast(res.ok ? "Đã xóa dự án." : res.error, res.ok ? "warn" : "error");
      }
    } else if (action === "delete-dept") {
      if (confirm("Bạn có chắc chắn muốn xóa phòng ban này?")) {
        const res = await S.deleteDepartment(actionEl.dataset.deptId);
        showToast(res.ok ? "Đã xóa phòng ban." : res.error, res.ok ? "warn" : "error");
      }
    } else if (action === "clear-work-data") {
      if (confirm("Xóa toàn bộ công việc, dự án và thông báo? (Giữ lại tài khoản người dùng & phòng ban)")) {
        await S.clearAllDataExceptAccounts();
        uiState.drawerTaskId = null;
        showToast("Đã xóa sạch công việc và dự án.", "warn");
      }
    } else if (action === "confirm-task") {
      S.confirmTask(actionEl.dataset.taskId);
      showToast("Đã xác nhận tiếp nhận nhiệm vụ!");
    } else if (action === "submit-review") {
      const form = actionEl.closest("form");
      const note = form ? form.querySelector("[name='note']")?.value || "" : "";
      S.submitForReview(actionEl.dataset.taskId, note);
      showToast("Đã gửi yêu cầu nghiệm thu!");
    } else if (action === "approve-task") {
      S.approveTask(actionEl.dataset.taskId, "Đã kiểm tra kết quả đầu ra đạt yêu cầu.");
      showToast("Đã nghiệm thu hoàn thành công việc!");
    } else if (action === "return-task") {
      const reason = prompt("Nhập nội dung cần bổ sung / chỉnh sửa:", "Cần bổ sung chi tiết kết quả đầu ra.");
      if (reason !== null) {
        S.returnTaskForRevision(actionEl.dataset.taskId, reason);
        showToast("Đã trả lại nhiệm vụ để bổ sung.", "warn");
      }
    } else if (action === "request-update") {
      const msg = prompt("Nhập lời nhắc tiến độ gửi tới người thực hiện:", "Đề nghị cập nhật tiến độ và các vướng mắc trước 17h hôm nay.");
      if (msg !== null) {
        S.requestUpdate(actionEl.dataset.taskId, msg);
        showToast("Đã gửi yêu cầu cập nhật tiến độ!");
      }
    } else if (action === "delete-task") {
      const tid = actionEl.dataset.taskId;
      if (confirm(`Bạn có chắc chắn muốn xóa công việc ${tid}?`)) {
        S.deleteTask(tid);
        uiState.drawerTaskId = null;
        showToast(`Đã xóa nhiệm vụ ${tid}.`, "warn");
      }
    } else if (action === "send-overdue-alert") {
      e.stopPropagation();
      S.sendOverdueAlert(actionEl.dataset.taskId);
      showToast(`Đã gửi cảnh báo quá hạn ${actionEl.dataset.taskId}!`, "warn");
    } else if (action === "select-chat-thread") {
      uiState.activeChatTaskId = actionEl.dataset.taskId;
      renderMain();
    } else if (action === "mark-all-read") {
      S.markAllNotificationsRead();
      window.FUTA.chatUnread?.markAll();
      showToast("Đã đánh dấu tất cả thông báo đã đọc.");
    } else if (action === "open-direct-notif") {
      navigate("direct"); window.FUTA.direct.select(actionEl.dataset.peer);
    } else if (action === "open-group-notif") {
      navigate("groups"); window.FUTA.groupChat.select(actionEl.dataset.group);
    } else if (action === "open-notif") {
      S.markNotificationRead(actionEl.dataset.notifId);
      if (actionEl.dataset.taskId) openTask(actionEl.dataset.taskId, "overview");
    } else if (action === "export-csv") {
      V.exportReportCSV(uiState);
      showToast("Đã xuất tệp báo cáo Excel / CSV!");
    } else if (action === "print-report") {
      window.print();
    } else if (action === "reset-report-filters") {
      uiState.reportFilters = { dept: "all", user: "all", project: "all", status: "all", dateFrom: "", dateTo: "" };
      renderMain();
    }
  });

  // Change Events
  document.addEventListener("change", async (e) => {
    if (e.target.dataset.orgGroup) {
      const result = await S.setOrgManager(e.target.dataset.orgGroup, e.target.value);
      showToast(result.ok ? "Đã lưu người quản lý." : result.error, result.ok ? "success" : "error");
      if (!result.ok) renderMain();
      return;
    }
    if (e.target.id === "toggleSelfRegister") {
      S.setAllowSelfRegister(e.target.checked);
      showToast(e.target.checked ? "Đã bật tự đăng ký tài khoản." : "Đã tắt tự đăng ký tài khoản.");
      return;
    }
    if (e.target.dataset.filter) {
      uiState.taskFilters[e.target.dataset.filter] = e.target.value;
      renderMain();
      return;
    }
    if (e.target.dataset.rfilter) {
      uiState.reportFilters[e.target.dataset.rfilter] = e.target.value;
      renderMain();
      return;
    }
    if (e.target.dataset.action === "upload-attachment" && e.target.files && e.target.files[0]) {
      const f = e.target.files[0];
      const kb = Math.max(1, Math.round(f.size / 1024));
      const sizeLabel = kb >= 1024 ? `${(kb / 1024).toFixed(1)} MB` : `${kb} KB`;
      S.addAttachment(e.target.dataset.taskId, { name: f.name, size: sizeLabel });
      showToast(`Đã đính kèm tệp "${f.name}"!`);
    }
  });

  // Form Submissions
  document.addEventListener("submit", async (e) => {
    const form = e.target.closest("form[data-action]");
    if (!form) return;
    e.preventDefault();
    const action = form.dataset.action;
    const fd = new FormData(form);
    const submitBtn = form.querySelector("button[type='submit']");
    const prevBtnHtml = submitBtn ? submitBtn.innerHTML : "";
    if (submitBtn && ["auth-login", "auth-register", "submit-user-form", "submit-change-password", "submit-reset-password", "submit-project-form", "submit-dept-form"].includes(action)) {
      submitBtn.disabled = true;
      submitBtn.textContent = "Đang xử lý...";
    }

    try {
    if (action === "auth-login") {
      const res = await S.login(fd.get("username"), fd.get("password"));
      if (!res.ok) {
        uiState.authError = res.error;
        renderAuthScreen();
        return;
      }
      uiState.authError = "";
      uiState.activeView = "dashboard";
      showToast(`Đăng nhập thành công: ${res.user.name}`);
    } else if (action === "auth-register") {
      const pwd = (fd.get("password") || "").toString();
      const confirmPwd = (fd.get("confirmPassword") || "").toString();
      if (pwd !== confirmPwd) {
        uiState.authError = "Mật khẩu xác nhận không khớp.";
        renderAuthScreen();
        return;
      }
      const res = await S.register({
        name: fd.get("name"),
        phone: fd.get("phone"),
        username: fd.get("username"),
        password: pwd,
        role: fd.get("role") || "Nhân viên thực hiện",
        deptId: fd.get("deptId")
      });
      if (!res.ok) {
        uiState.authError = res.error;
        renderAuthScreen();
        return;
      }
      uiState.authError = "";
      uiState.activeView = "mytasks";
      showToast(res.warning || `Tạo tài khoản thành công! Chào mừng ${res.user.name}.`, res.warning ? 'warn' : 'success');
    } else if (action === "submit-user-form") {
      const editId = form.dataset.editUserId;
      if (editId) {
        const res = await S.updateAccount(editId, {
          name: fd.get("name"),
          phone: fd.get("phone"),
          role: fd.get("role"),
          tier: Number(fd.get("tier")),
          deptId: fd.get("deptId")
        });
        if (!res.ok) {
          showToast(res.error, "error");
          return;
        }
        showToast(res.warning || "Đã cập nhật thông tin tài khoản!", res.warning ? 'warn' : 'success');
      } else {
        const res = await S.createAccount({
          name: fd.get("name"),
          phone: fd.get("phone"),
          username: fd.get("username"),
          password: fd.get("password"),
          role: fd.get("role"),
          tier: Number(fd.get("tier")),
          deptId: fd.get("deptId")
        });
        if (!res.ok) {
          showToast(res.error, "error");
          return;
        }
        showToast(res.warning || `Đã tạo tài khoản "${res.user.username}" trên hệ thống!`, res.warning ? 'warn' : 'success');
      }
      uiState.modalType = null;
      uiState.modalEditId = null;
      renderModal();
    } else if (action === "submit-change-password") {
      const np = (fd.get("newPassword") || "").toString();
      const cp = (fd.get("confirmPassword") || "").toString();
      if (np !== cp) {
        showToast("Mật khẩu mới nhập lại không khớp!", "error");
        return;
      }
      const res = await S.changeOwnPassword(fd.get("currentPassword"), np);
      if (!res.ok) {
        showToast(res.error, "error");
        return;
      }
      uiState.modalType = null;
      renderModal();
      showToast("Đã đổi mật khẩu thành công!");
    } else if (action === "submit-reset-password") {
      const np = (fd.get("newPassword") || "").toString();
      const cp = (fd.get("confirmPassword") || "").toString();
      if (np !== cp) {
        showToast("Mật khẩu nhập lại không khớp!", "error");
        return;
      }
      const res = await S.adminResetPassword(form.dataset.userId, np);
      if (!res.ok) {
        showToast(res.error, "error");
        return;
      }
      uiState.modalType = null;
      uiState.modalEditId = null;
      renderModal();
      showToast("Đã đặt lại mật khẩu cho người dùng!");
    } else if (action === "submit-project-form") {
      const payload = { code:fd.get("code"), name:fd.get("name"), targetDate:fd.get("targetDate"), ownerId:fd.get("ownerId") };
      const editing = form.dataset.editId;
      const res = editing ? await S.editProject(editing,payload) : await S.addProject(payload);
      if (!res.ok) { showToast(res.error,"error"); return; }
      uiState.modalType = null; uiState.modalEditId = null; renderModal();
      showToast(editing ? "Đã cập nhật dự án." : "Đã tạo dự án.");
    } else if (action === "submit-dept-form") {
      const res = await S.addDepartment({ id:fd.get("id"), name:fd.get("name"), desc:fd.get("desc"), color:form.dataset.editId ? S.getDept(form.dataset.editId).color : undefined });
      if (!res.ok) { showToast(res.error,"error"); return; }
      const editing = form.dataset.editId;
      uiState.modalType = null; uiState.modalEditId = null; renderModal();
      showToast(editing ? "Đã cập nhật phòng ban." : "Đã thêm phòng ban mới.");
    } else if (action === "submit-task-form") {
      const editId = form.dataset.editId;
      const title = (fd.get("title") || "").toString().trim();
      const startDate = fd.get("startDate");
      const dueDate = fd.get("dueDate");
      if (!title) {
        showToast("Vui lòng nhập tên công việc!", "error");
        return;
      }
      if (dueDate < startDate) {
        showToast("Thời hạn hoàn thành phải sau hoặc bằng ngày bắt đầu!", "error");
        return;
      }
      const collaboratorIds = Array.from(form.querySelectorAll("input[name='collaborators']:checked")).map((el) => el.value);
      const fileInput = form.querySelector("input[name='attachment']");
      const newAtts = [];
      if (fileInput && fileInput.files) {
        Array.from(fileInput.files).forEach((f) => {
          const kb = Math.max(1, Math.round(f.size / 1024));
          newAtts.push({
            id: "a_" + Date.now() + "_" + Math.floor(Math.random() * 999),
            name: f.name,
            size: kb >= 1024 ? `${(kb / 1024).toFixed(1)} MB` : `${kb} KB`,
            addedBy: S.currentUser().name,
            addedAt: S.todayStr()
          });
        });
      }
      const payload = {
        title,
        description: (fd.get("description") || "").toString(),
        deptId: fd.get("deptId"),
        projectId: fd.get("projectId"),
        assigneeId: fd.get("assigneeId"),
        reviewerId: fd.get("reviewerId"),
        startDate,
        dueDate,
        dueTime: (fd.get("dueTime") || "").toString(),
        priority: fd.get("priority"),
        deliverable: (fd.get("deliverable") || "").toString(),
        collaboratorIds
      };
      if (editId) {
        const prev = S.getState().tasks.find((t) => t.id === editId);
        if (prev && newAtts.length) payload.attachments = [...(prev.attachments || []), ...newAtts];
        payload.history = [...(prev?.history || []), { text: S.currentUser().name + " đã cập nhật thông tin nhiệm vụ", time: new Date().toISOString(), dueTime: payload.dueTime }];
        S.updateTask(editId, payload);
        showToast(`Đã cập nhật công việc ${editId}!`);
      } else {
        payload.attachments = newAtts;
        if (fd.get('recurring')) {
          const lead = Number(fd.get('leadDays'));
          if (!Number.isInteger(lead) || lead < 0 || lead > 30 || dueDate < S.todayStr()) {
            showToast('Hạn đầu tiên phải từ hôm nay và số ngày nhắc từ 0 đến 30.', 'error'); return;
          }
          if (submitBtn) submitBtn.disabled = true;
          try {
            const created = await S.createRecurring(payload, lead);
            showToast('Đã tạo lịch hàng tháng và công việc ' + created.id);
          } catch (err) {
            showToast(err.code === 'PGRST202' ? 'Hãy chạy recurring_tasks.sql trên Supabase.' : err.message, 'error');
            if (submitBtn) submitBtn.disabled = false;
            return;
          }
        } else {
          const created = S.addTask(payload);
          showToast(`Đã tạo và giao nhiệm vụ ${created.id}!`);
        }
      }
      uiState.modalType = null;
      uiState.modalEditId = null;
      renderModal();
    } else if (action === "update-progress") {
      S.updateProgress(form.dataset.taskId, fd.get("progress"), fd.get("note"));
      showToast(`Đã cập nhật tiến độ lên ${fd.get("progress")}%!`);
    } else if (action === "send-drawer-chat" || action === "send-hub-chat") {
      const msg = (fd.get("message") || "").toString().trim();
      if (!msg) return;
      const isDir = form.querySelector("input[name='isDirective']")?.checked;
      S.sendComment(form.dataset.taskId, msg, isDir ? "directive" : "comment");
      form.reset();
    } else if (action === "save-delay-info") {
      S.saveDelayInfo(form.dataset.taskId, fd.get("delayCause"), fd.get("delayHandlingStatus"), fd.get("delayPlan"));
      showToast("Đã lưu nguyên nhân & phương án xử lý quá hạn!");
    }
    } finally {
      if (submitBtn && submitBtn.isConnected) {
        submitBtn.disabled = false;
        submitBtn.innerHTML = prevBtnHtml;
      }
    }
  });

  // Static Controls
  document.getElementById("syncBtn").addEventListener("click", async () => {
    const res = await S.refresh(false);
    showToast(res.ok ? "Đã đồng bộ dữ liệu mới nhất!" : res.error || "Không thể đồng bộ.", res.ok ? "success" : "error");
  });

  document.getElementById("quickCreateBtn").addEventListener("click", () => {
    uiState.modalType = "task-form";
    uiState.modalEditId = null;
    renderModal();
  });

  document.getElementById("notifBtn").addEventListener("click", (e) => {
    e.stopPropagation();
    uiState.notifOpen = !uiState.notifOpen;
    renderNotifications();
  });

  document.getElementById("openRoadmapBtn").addEventListener("click", () => {
    uiState.modalType = "roadmap";
    closeMobileSidebar();
    renderModal();
  });

  document.getElementById("changePwdBtn").addEventListener("click", () => {
    uiState.modalType = "change-pwd";
    closeMobileSidebar();
    renderModal();
  });

  document.getElementById("logoutBtn").addEventListener("click", () => {
    uiState.drawerTaskId = null;
    uiState.modalType = null;
    uiState.notifOpen = false;
    uiState.authError = "";
    uiState.authTab = "login";
    closeMobileSidebar();
    S.logout();
    showToast("Đã đăng xuất.");
  });

  document.getElementById("taskDrawerBackdrop").addEventListener("click", () => {
    uiState.drawerTaskId = null;
    renderDrawer();
  });

  document.getElementById("modalBackdrop").addEventListener("click", () => {
    uiState.modalType = null;
    uiState.modalEditId = null;
    renderModal();
  });

  function setSidebarCollapsed(collapsed) {
    document.body.classList.toggle("sidebar-collapsed", collapsed);
    const button = document.getElementById("mobileMenuBtn");
    button.setAttribute("aria-expanded", String(!collapsed));
    button.title = collapsed ? "Mở rộng thanh bên" : "Thu gọn thanh bên";
    button.setAttribute("aria-label", button.title);
    const label = button.querySelector(".sidebar-toggle-label");
    if (label) label.textContent = collapsed ? "Mở rộng" : "Thu gọn";
    try { localStorage.setItem("fhs_sidebar_collapsed", String(collapsed)); } catch (_) {}
  }
  try { setSidebarCollapsed(localStorage.getItem("fhs_sidebar_collapsed") === "true"); }
  catch (_) { setSidebarCollapsed(false); }
  document.getElementById("mobileMenuBtn").addEventListener("click", () => {
    if (window.matchMedia("(max-width: 920px)").matches) {
      document.getElementById("sidebar").classList.add("open");
      document.getElementById("sidebarBackdrop").classList.add("open");
    } else {
      setSidebarCollapsed(!document.body.classList.contains("sidebar-collapsed"));
    }
  });

  document.getElementById("sidebarCloseBtn").addEventListener("click", closeMobileSidebar);
  document.getElementById("sidebarBackdrop").addEventListener("click", closeMobileSidebar);

  document.getElementById("globalSearchInput").addEventListener("input", (e) => {
    uiState.taskFilters.search = e.target.value;
    if (uiState.activeView !== "tasks" && e.target.value.trim().length >= 2) {
      uiState.activeView = "tasks";
      renderSidebarNav();
      const meta = VIEW_META.tasks;
      document.getElementById("pageTitle").textContent = meta.title;
      document.getElementById("pageSubtitle").textContent = meta.subtitle;
    }
    if (uiState.activeView === "tasks") renderMain();
  });

  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") {
      if (uiState.modalType) {
        uiState.modalType = null;
        renderModal();
      } else if (uiState.drawerTaskId) {
        uiState.drawerTaskId = null;
        renderDrawer();
      } else if (uiState.notifOpen) {
        uiState.notifOpen = false;
        renderNotifications();
      }
    }
  });

  document.addEventListener('fhs-open-direct', e => {
    if (!S.currentUser() || !S.getUser(e.detail?.id) || e.detail.id === S.currentUser().id) return;
    navigate('direct');
    window.FUTA.direct.select(e.detail.id);
  });
  document.addEventListener('fhs-exec-alert', e => {
    const items = e.detail || [];
    if (items.length) showToast(`Cảnh báo công việc: ${items[0].id} · ${items[0].reason}${items.length > 1 ? ' và ' + (items.length-1) + ' cảnh báo khác' : ''}`, 'warning');
  });
  S.subscribe(() => renderAll());
  document.addEventListener('fhs-unread-change', e => {
    if (!S.currentUser()) return;
    renderSidebarNav(); renderNotifications();
    for (const item of e.detail.newItems || []) {
      const name = item.kind === 'direct' ? S.getUser(item.peerId)?.name || 'Thành viên' : item.name;
      showToast(item.kind === 'direct' ? `Tin nhắn mới từ ${name}` : item.mentionId
        ? `${item.senderName || 'Thành viên'} đã nhắc bạn trong nhóm ${name}`
        : `${item.senderName || 'Thành viên'} gửi tin trong nhóm ${name}`);
    }
  });
  hydrateStaticIcons();
  S.initCloud();
})();
