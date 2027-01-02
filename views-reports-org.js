(function () {
  let reportTitle = "Báo cáo công việc FUTA Hà Sơn";
  document.addEventListener("input", e => { if (e.target.id === "reportTitle") { reportTitle = e.target.value; const h=document.querySelector(".report-print-title"); if(h) h.textContent=reportTitle || "Báo cáo công việc"; } });
  const C = window.FUTA.constants;
  const S = window.FUTA.store;
  const UI = window.FUTA.ui;
  const icon = window.FUTA.icon;

  window.FUTA.views = window.FUTA.views || {};

  function filterReportTasks(tasks, rf) {
    return tasks.filter((t) => {
      const ds = S.getDisplayStatus(t);
      if (rf.dept !== "all" && t.deptId !== rf.dept) return false;
      if (rf.user !== "all" && t.assigneeId !== rf.user && !(t.collaboratorIds || []).includes(rf.user)) return false;
      if (rf.project !== "all" && t.projectId !== rf.project) return false;
      if (rf.status !== "all") {
        if (rf.status === "overdue" ? ds !== "overdue" : t.status !== rf.status) return false;
      }
      if (rf.dateFrom && t.dueDate < rf.dateFrom) return false;
      if (rf.dateTo && t.dueDate > rf.dateTo) return false;
      return true;
    });
  }

  window.FUTA.views.exportReportCSV = function (uiState) {
    const user = S.currentUser();
    const list = filterReportTasks(S.getScopedTasks(user), uiState.reportFilters);

    const headers = [
      "Mã việc",
      "Tên công việc",
      "Phòng ban",
      "Dự án",
      "Người giao",
      "Người phụ trách",
      "Ngày bắt đầu",
      "Hạn hoàn thành",
      "Ưu tiên",
      "Trạng thái hiển thị",
      "Tiến độ (%)",
      "Ngày hoàn thành",
      "Nguyên nhân chậm",
      "Tình trạng xử lý"
    ];

    const escCsv = (val) => `"${String(val == null ? "" : val).replace(/"/g, '""')}"`;

    const rows = list.map((t) => [
      t.id,
      t.title,
      S.getDept(t.deptId).name,
      S.getProject(t.projectId)?.name || "",
      S.getUser(t.assignerId)?.name || "",
      S.getUser(t.assigneeId)?.name || "",
      t.startDate,
      t.dueDate,
      C.PRIORITY_META[t.priority]?.label || t.priority,
      C.STATUS_META[S.getDisplayStatus(t)]?.label || t.status,
      t.progress,
      t.completedAt || "",
      t.delayCause || "",
      t.delayHandlingStatus || ""
    ]);

    const csv = "\uFEFF" + [[reportTitle || "Báo cáo công việc"], headers, ...rows].map((r) => r.map(escCsv).join(",")).join("\r\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = (reportTitle || "Bao_cao_cong_viec").replace(/[\\/:*?"<>|]/g,"_") + "_" + S.todayStr() + ".csv";
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  window.FUTA.views.renderReports = function (uiState) {
    const user = S.currentUser();
    const scoped = S.getScopedTasks(user);
    const rf = uiState.reportFilters;
    const list = filterReportTasks(scoped, rf);
    const m = S.computeMetrics(list);
    const departments = S.getDepartments();
    const users = S.getUsers();
    const projects = S.getProjects();

    const deptStats = UI.computeDeptBreakdown(list).filter((d) => rf.dept === "all" || d.id === rf.dept);

    const userStats = users
      .map((u) => {
        const uTasks = list.filter((t) => t.assigneeId === u.id);
        return { user: u, ...S.computeMetrics(uTasks) };
      })
      .filter((x) => x.total > 0)
      .sort((a, b) => b.onTimeRate - a.onTimeRate || b.completed - a.completed);

    const projStats = projects
      .map((p) => {
        const pTasks = list.filter((t) => t.projectId === p.id);
        return { project: p, ...S.computeMetrics(pTasks) };
      })
      .filter((x) => x.total > 0);

    const statusSegments = [
      { label: "Hoàn thành", value: m.completed, color: "#059669" },
      { label: "Đang thực hiện", value: list.filter((t) => S.getDisplayStatus(t) === "in_progress").length, color: "#0284c7" },
      { label: "Chờ nghiệm thu", value: list.filter((t) => S.getDisplayStatus(t) === "pending_review").length, color: "#d97706" },
      { label: "Chờ xác nhận", value: list.filter((t) => S.getDisplayStatus(t) === "pending_confirm").length, color: "#6366f1" },
      { label: "Quá hạn", value: m.overdue, color: "#dc2626" }
    ];

    return `
<h1 class="report-print-title">${UI.esc(reportTitle)}</h1>
      <div class="report-title-field no-print"><label for="reportTitle">Tiêu đề báo cáo</label><input class="input" id="reportTitle" maxlength="160" value="${UI.esc(reportTitle)}" placeholder="Nhập tiêu đề báo cáo"></div>
            <div class="card mb-16 no-print">
        <div class="card-header">
          <div>
            <h2 class="card-title">${icon("chart", 17)} Bộ lọc báo cáo &amp; thống kê tổng hợp</h2>
            <p class="card-subtitle">Phân tích theo cá nhân, phòng ban, dự án, khoảng thời gian, trạng thái và tỷ lệ đúng hạn</p>
          </div>
          <div class="inline-flex">
            <button class="btn btn-sm btn-secondary" data-action="export-csv">${icon("download", 14)} Xuất Excel / CSV</button>
            <button class="btn btn-sm btn-primary" data-action="print-report">${icon("printer", 14)} In báo cáo</button>
          </div>
        </div>
        <div class="card-body">
          <div class="filter-row">
            <select class="select" data-rfilter="dept">
              <option value="all">Tất cả phòng ban</option>
              ${departments.map((d) => `<option value="${d.id}" ${rf.dept === d.id ? "selected" : ""}>${UI.esc(d.name)}</option>`).join("")}
            </select>

            <select class="select" data-rfilter="user">
              <option value="all">Tất cả nhân sự</option>
              ${users.map((u) => `<option value="${u.id}" ${rf.user === u.id ? "selected" : ""}>${UI.esc(u.name)} (${UI.esc(S.getDept(u.deptId).name)})</option>`).join("")}
            </select>

            <select class="select" data-rfilter="project">
              <option value="all">Tất cả dự án</option>
              ${projects.map((p) => `<option value="${p.id}" ${rf.project === p.id ? "selected" : ""}>${UI.esc(p.code)} — ${UI.esc(p.name)}</option>`).join("")}
            </select>

            <select class="select" data-rfilter="status">
              <option value="all">Mọi trạng thái</option>
              ${Object.values(C.STATUS_META).map((s) => `<option value="${s.key}" ${rf.status === s.key ? "selected" : ""}>${UI.esc(s.label)}</option>`).join("")}
            </select>

            <input type="date" class="input" data-rfilter="dateFrom" value="${UI.esc(rf.dateFrom)}" title="Hạn hoàn thành từ ngày" />
            <input type="date" class="input" data-rfilter="dateTo" value="${UI.esc(rf.dateTo)}" title="Hạn hoàn thành đến ngày" />
            <button class="btn btn-sm btn-ghost" data-action="reset-report-filters">Đặt lại</button>
          </div>
        </div>
      </div>

      <div class="kpi-grid">
        <div class="kpi-card" style="--accent:#0f172a;--accent-bg:#f1f5f9">
          <span class="kpi-label">Tổng số công việc</span>
          <div class="kpi-value">${m.total}</div>
          <div class="kpi-foot">Tiến độ trung bình: <strong>${m.avgProgress}%</strong></div>
        </div>
        <div class="kpi-card" style="--accent:#059669;--accent-bg:#d1fae5">
          <span class="kpi-label">Hoàn thành</span>
          <div class="kpi-value" style="color:#059669">${m.completed}</div>
          <div class="kpi-foot">Tỷ lệ hoàn thành: <strong>${m.completionRate}%</strong></div>
        </div>
        <div class="kpi-card" style="--accent:#f15a24;--accent-bg:#fff1eb">
          <span class="kpi-label">Tỷ lệ đúng hạn</span>
          <div class="kpi-value" style="color:var(--brand)">${m.onTimeRate}%</div>
          <div class="kpi-foot">${m.completedOnTime} việc đạt SLA thời hạn</div>
        </div>
        <div class="kpi-card" style="--accent:#dc2626;--accent-bg:#fee2e2">
          <span class="kpi-label">Số công việc quá hạn</span>
          <div class="kpi-value" style="color:#dc2626">${m.overdue}</div>
          <div class="kpi-foot">Cần ưu tiên xử lý &amp; giải trình</div>
        </div>
      </div>

      <div class="grid-3-2">
        <div class="card">
          <div class="card-header"><h2 class="card-title">Báo cáo hiệu suất theo phòng ban</h2></div>
          <div class="table-wrap">
            <table class="data-table">
              <thead>
                <tr>
                  <th>Phòng ban</th>
                  <th style="text-align:right">Tổng</th>
                  <th style="text-align:right">Hoàn thành</th>
                  <th style="text-align:right">Quá hạn</th>
                  <th style="text-align:right">Đúng hạn</th>
                  <th style="min-width:110px">Tiến độ TB</th>
                </tr>
              </thead>
              <tbody>
                ${deptStats
                  .map(
                    (d) => `
                      <tr>
                        <td><strong>${UI.esc(d.name)}</strong></td>
                        <td style="text-align:right">${d.total}</td>
                        <td style="text-align:right;color:#059669;font-weight:700">${d.completed}</td>
                        <td style="text-align:right;color:${d.overdue > 0 ? "#dc2626" : "var(--text-muted)"};font-weight:700">${d.overdue}</td>
                        <td style="text-align:right;font-weight:700">${d.onTimeRate}%</td>
                        <td>${UI.progressBar(d.avgProgress, d.overdue > 0 ? "overdue" : "progress")}</td>
                      </tr>
                    `
                  )
                  .join("")}
              </tbody>
            </table>
          </div>
        </div>

        <div class="card">
          <div class="card-header"><h2 class="card-title">Cơ cấu trạng thái</h2></div>
          <div class="card-body">${UI.renderDonut(statusSegments, `${m.total}`, "Nhiệm vụ")}</div>
        </div>
      </div>

      <div class="grid-2">
        <div class="card">
          <div class="card-header"><h2 class="card-title">Đánh giá hiệu quả theo cá nhân</h2></div>
          <div class="table-wrap">
            <table class="data-table">
              <thead>
                <tr>
                  <th>Nhân sự</th>
                  <th>Phòng ban</th>
                  <th style="text-align:right">Tổng</th>
                  <th style="text-align:right">HT</th>
                  <th style="text-align:right">Quá hạn</th>
                  <th style="text-align:right">Đúng hạn</th>
                </tr>
              </thead>
              <tbody>
                ${
                  userStats.length
                    ? userStats
                        .map(
                          (x) => `
                            <tr>
                              <td>
                                <div class="inline-flex">
                                  ${UI.avatarHtml(x.user, "avatar-sm")}
                                  <div>
                                    <div style="font-weight:600">${UI.esc(x.user.name)}</div>
                                    <div class="text-xs muted">${UI.esc(x.user.role)}</div>
                                  </div>
                                </div>
                              </td>
                              <td>${UI.deptChip(x.user.deptId)}</td>
                              <td style="text-align:right">${x.total}</td>
                              <td style="text-align:right;color:#059669;font-weight:700">${x.completed}</td>
                              <td style="text-align:right;color:${x.overdue > 0 ? "#dc2626" : "var(--text-muted)"};font-weight:700">${x.overdue}</td>
                              <td style="text-align:right">
                                <span class="badge ${x.onTimeRate >= 80 ? "st-completed" : x.onTimeRate >= 50 ? "st-pending_review" : "st-overdue"}">${x.onTimeRate}%</span>
                              </td>
                            </tr>
                          `
                        )
                        .join("")
                    : `<tr><td colspan="6"><div class="empty-state">Chưa có dữ liệu công việc theo cá nhân</div></td></tr>`
                }
              </tbody>
            </table>
          </div>
        </div>

        <div class="card">
          <div class="card-header"><h2 class="card-title">Báo cáo theo dự án</h2></div>
          <div class="table-wrap">
            <table class="data-table">
              <thead>
                <tr>
                  <th>Dự án</th>
                  <th style="text-align:right">Tổng</th>
                  <th style="text-align:right">HT</th>
                  <th style="text-align:right">Quá hạn</th>
                  <th style="min-width:110px">Tiến độ</th>
                </tr>
              </thead>
              <tbody>
                ${
                  projStats.length
                    ? projStats
                        .map(
                          (x) => `
                            <tr>
                              <td>
                                <span class="badge" style="background:#f1f5f9;color:${x.project.color};margin-bottom:3px">${UI.esc(x.project.code)}</span>
                                <div style="font-weight:600;font-size:12.5px">${UI.esc(x.project.name)}</div>
                              </td>
                              <td style="text-align:right">${x.total}</td>
                              <td style="text-align:right;color:#059669;font-weight:700">${x.completed}</td>
                              <td style="text-align:right;color:${x.overdue > 0 ? "#dc2626" : "var(--text-muted)"};font-weight:700">${x.overdue}</td>
                              <td>${UI.progressBar(x.avgProgress, x.overdue > 0 ? "overdue" : "progress")}</td>
                            </tr>
                          `
                        )
                        .join("")
                    : `<tr><td colspan="5"><div class="empty-state">Chưa có dữ liệu dự án</div></td></tr>`
                }
              </tbody>
            </table>
          </div>
        </div>
      </div>
    `;
  };

  // ===== User & Password Management View =====
  window.FUTA.views.renderUsers = function () {
    const me = S.currentUser();
    const admin = S.isAdmin(me);
    const users = S.getUsers();
    const allowSelfReg = S.getState().allowSelfRegister !== false;

    const countT1 = users.filter((u) => u.tier === 1).length;
    const countT2 = users.filter((u) => u.tier === 2).length;
    const countT3 = users.filter((u) => u.tier === 3).length;
    const countLocked = users.filter((u) => u.status === "locked").length;

    return `
      <div class="kpi-grid">
        <div class="kpi-card" style="--accent:#0f172a;--accent-bg:#f1f5f9">
          <span class="kpi-label">Tổng số tài khoản</span>
          <div class="kpi-value">${users.length}</div>
          <div class="kpi-foot">${countLocked > 0 ? `${countLocked} đang tạm khóa` : "Tất cả đang hoạt động"}</div>
        </div>
        <div class="kpi-card" style="--accent:#f15a24;--accent-bg:#fff1eb">
          <span class="kpi-label">Cấp 1 — Ban lãnh đạo</span>
          <div class="kpi-value" style="color:var(--brand)">${countT1}</div>
          <div class="kpi-foot">Toàn quyền quản trị</div>
        </div>
        <div class="kpi-card" style="--accent:#0284c7;--accent-bg:#e0f2fe">
          <span class="kpi-label">Cấp 2 — Trưởng phòng</span>
          <div class="kpi-value" style="color:#0284c7">${countT2}</div>
          <div class="kpi-foot">Quản lý theo phòng ban</div>
        </div>
        <div class="kpi-card" style="--accent:#059669;--accent-bg:#d1fae5">
          <span class="kpi-label">Cấp 3 — Nhân viên</span>
          <div class="kpi-value" style="color:#059669">${countT3}</div>
          <div class="kpi-foot">Thực thi &amp; báo cáo</div>
        </div>
      </div>

      ${
        admin
          ? `
            <div class="card mb-16">
              <div class="card-body" style="display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:12px">
                <div>
                  <div style="font-weight:700;color:var(--navy)">Cấu hình đăng ký &amp; bảo mật tài khoản</div>
                  <div class="text-sm muted">Dữ liệu đồng bộ tập trung trên <strong>Supabase PostgreSQL</strong>. Mật khẩu mã hóa <strong>bcrypt</strong> trên máy chủ.</div>
                </div>
                <div class="inline-flex" style="flex-wrap:wrap;gap:14px">
                  <label class="inline-flex text-sm" style="cursor:pointer;font-weight:600">
                    <input type="checkbox" id="toggleSelfRegister" ${allowSelfReg ? "checked" : ""} />
                    Cho phép nhân viên tự đăng ký từ màn hình đăng nhập
                  </label>
                  <button class="btn btn-sm btn-primary" data-action="open-create-user">${icon("userPlus", 14)} Tạo tài khoản mới</button>
                </div>
              </div>
            </div>
          `
          : `<div class="callout callout-info">${icon("info", 16)} Bạn đang xem danh sách nhân sự. Chỉ <strong>Cấp 1 — Ban lãnh đạo / Quản trị viên</strong> mới có quyền tạo tài khoản, khóa hoặc đặt lại mật khẩu.</div>`
      }

      <div class="card">
        <div class="card-header">
          <div>
            <h2 class="card-title">${icon("users", 17)} Danh sách tài khoản người dùng (${users.length})</h2>
            <p class="card-subtitle">Quản lý đăng nhập, phân quyền 3 cấp, phòng ban và trạng thái tài khoản</p>
          </div>
          ${admin ? `<button class="btn btn-sm btn-secondary" data-action="open-change-password">${icon("key", 14)} Đổi mật khẩu của tôi</button>` : ""}
        </div>
        <div class="directory-filter"><label for="accountSearch">Tìm tài khoản</label><input id="accountSearch" class="input" type="search" placeholder="Tên, email, điện thoại, phòng ban, chức danh, cấp..." value="${UI.esc(window.FUTA.directory.getUserQuery())}"><small id="accountSearchCount">${users.filter(window.FUTA.directory.userMatch).length} kết quả</small></div>
        <div class="table-wrap">
          <table class="data-table">
            <thead>
              <tr>
                <th>Nhân sự</th>
                <th>Tên đăng nhập / Email</th>
                <th>Chức danh</th>
                <th>Phòng ban</th>
                <th>Cấp phân quyền</th>
                <th>Trạng thái</th>
                ${admin ? `<th style="text-align:right">Thao tác</th>` : ""}
              </tr>
            </thead>
            <tbody>
              ${users
                .map((u) => {
                  const tierBadge =
                    u.tier === 1
                      ? `<span class="badge" style="background:var(--brand-soft);color:var(--brand);border-color:var(--brand-border)">Cấp 1 · Quản trị</span>`
                      : u.tier === 2
                      ? `<span class="badge st-in_progress">Cấp 2 · Trưởng phòng</span>`
                      : `<span class="badge st-completed">Cấp 3 · Nhân viên</span>`;
                  const isMe = u.id === me.id;
                  return `
                    <tr data-account-search="${UI.esc(window.FUTA.directory.userValues(u).join(' '))}" ${window.FUTA.directory.userMatch(u) ? '' : 'hidden'}>
                      <td>
                        <div class="inline-flex">
                          <button type="button" class="profile-zoom-trigger" data-chat-profile="${UI.esc(u.id)}" aria-label="Xem hồ sơ ${UI.esc(u.name)}">${UI.avatarHtml(u, "avatar-sm")}</button>
                          <div>
                            <div style="font-weight:650;color:var(--navy)">${UI.esc(u.name)} ${isMe ? `<span class="badge" style="background:#f1f5f9;color:#475569;padding:1px 6px;font-size:10px">Bạn</span>` : ""}</div>
                            <div class="text-xs muted">Điện thoại · ${UI.esc(u.phone || "Chưa cập nhật")}</div>
                          </div>
                        </div>
                      </td>
                      <td style="font-family:ui-monospace,Consolas,monospace;font-size:12.5px">${UI.esc(u.username)}</td>
                      <td>${UI.esc(u.role)}</td>
                      <td>${UI.deptChip(u.deptId)}</td>
                      <td>${tierBadge}</td>
                      <td>
                        ${
                          u.status === "locked"
                            ? `<span class="badge st-overdue">${icon("lock", 11)} Đã khóa</span>`
                            : `<span class="badge st-completed">Hoạt động</span>`
                        }
                      </td>
                      ${
                        admin
                          ? `
                            <td style="text-align:right;white-space:nowrap">
                              <button class="btn btn-xs btn-secondary" data-action="open-reset-pwd" data-user-id="${UI.esc(u.id)}" title="Đặt lại mật khẩu">${icon("key", 12)} Mật khẩu</button>
                              <button class="btn btn-xs btn-ghost" data-action="open-edit-user" data-user-id="${UI.esc(u.id)}" title="Sửa thông tin">${icon("edit", 12)}</button>
                              ${
                                !isMe
                                  ? `
                                    <button class="btn btn-xs btn-ghost" data-action="toggle-lock-user" data-user-id="${UI.esc(u.id)}" title="${u.status === "locked" ? "Mở khóa" : "Khóa tài khoản"}">${icon(u.status === "locked" ? "unlock" : "lock", 12)}</button>
                                    <button class="btn btn-xs btn-danger-soft" data-action="delete-user" data-user-id="${UI.esc(u.id)}" title="Xóa tài khoản">${icon("trash", 12)}</button>
                                  `
                                  : ""
                              }
                            </td>
                          `
                          : ""
                      }
                    </tr>
                  `;
                })
                .join("")}
            </tbody>
          </table>
        </div>
      </div>

      ${
        admin
          ? `
            <div class="card mt-12" style="border-color:#fecaca;background:#fffafa">
              <div class="card-body" style="display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:12px">
                <div>
                  <div style="font-weight:700;color:#991b1b">Vùng thao tác dữ liệu (Quản trị viên)</div>
                  <div class="text-xs muted">Xóa toàn bộ công việc, dự án và thông báo trên cơ sở dữ liệu (giữ nguyên tài khoản &amp; phòng ban).</div>
                </div>
                <div class="inline-flex">
                  <button class="btn btn-xs btn-danger" data-action="clear-work-data">Xóa tất cả công việc &amp; dự án</button>
                </div>
              </div>
            </div>
          `
          : ""
      }
    `;
  };

  window.FUTA.views.renderOrg = function () {
    const allTasks = S.getState().tasks;
    const departments = S.getDepartments();
    const projects = S.getProjects();
    const users = S.getUsers();
    const admin = S.isAdmin();

    S.loadOrgManagers();
    const { managers, error, loaded } = S.getOrgManagers();
    const managerPicker = (group, deptId = null) => {
      const eligible = users.filter(u => u.status === 'active' && (deptId
        ? u.tier === 1 || (u.tier === 2 && u.deptId === deptId)
        : u.tier === 1));
      const selected = S.getUser(managers[group]);
      if (!loaded) return `<span class="text-sm muted">${UI.esc(error || 'Đang tải người quản lý...')}</span>`;
      if (!admin) return `<strong>${UI.esc(selected?.name || 'Chưa phân công')}</strong>`;
      return `<select class="select" aria-label="Người quản lý ${UI.esc(deptId || 'công ty')}" data-org-group="${UI.esc(group)}">
        <option value="">Chưa phân công</option>${eligible.map(u => `<option value="${UI.esc(u.id)}" ${managers[group] === u.id ? 'selected' : ''}>${UI.esc(u.name)} · Cấp ${u.tier}</option>`).join('')}</select>`;
    };

    return `
      <div class="card mb-20">
        <div class="card-header">
          <div>
            <h2 class="card-title">${icon("shield", 17)} Mô hình quản trị 3 cấp FUTA HÀ SƠN</h2>
            <p class="card-subtitle">Phân quyền xuyên suốt từ Ban lãnh đạo đến từng nhân viên thực hiện</p>
          </div>
          ${admin ? `<button class="btn btn-sm btn-secondary" data-action="go-view" data-view="users">${icon("userPlus", 14)} Quản lý tài khoản</button>` : ""}
        </div>
        <div class="card-body">
          <div class="grid-3" style="margin-bottom:0">
            <div style="padding:15px;border:1px solid var(--brand-border);background:var(--brand-soft);border-radius:11px">
              <span class="badge" style="background:var(--brand);color:#fff;margin-bottom:8px">Cấp 1 — Ban lãnh đạo</span>
              <div style="font-weight:700;color:var(--navy);margin-bottom:6px">Điều hành tổng thể &amp; quản trị</div>
              <p class="text-sm" style="margin:0;color:var(--navy-3)">Theo dõi toàn bộ phòng ban, tạo tài khoản/mật khẩu, quản lý dự án, giao việc và nghiệm thu cấp công ty.</p>
            </div>
            <div style="padding:15px;border:1px solid #bae6fd;background:#f0f9ff;border-radius:11px">
              <span class="badge" style="background:#0284c7;color:#fff;margin-bottom:8px">Cấp 2 — Trưởng phòng / Bộ phận</span>
              <div style="font-weight:700;color:var(--navy);margin-bottom:6px">Quản lý &amp; điều phối phòng ban</div>
              <p class="text-sm" style="margin:0;color:var(--navy-3)">Tiếp nhận nhiệm vụ, phân công nhân sự, kiểm soát tiến độ, nghiệm thu nội bộ và báo cáo định kỳ.</p>
            </div>
            <div style="padding:15px;border:1px solid #a7f3d0;background:#ecfdf5;border-radius:11px">
              <span class="badge" style="background:#059669;color:#fff;margin-bottom:8px">Cấp 3 — Nhân viên thực hiện</span>
              <div style="font-weight:700;color:var(--navy);margin-bottom:6px">Thực thi &amp; báo cáo kết quả</div>
              <p class="text-sm" style="margin:0;color:var(--navy-3)">Xác nhận tiếp nhận, cập nhật % tiến độ, nộp kết quả đầu ra và trao đổi trực tiếp trên đầu việc.</p>
            </div>
          </div>
        </div>
      </div>

      <div class="card mb-20">
        <div class="card-body">
          <div class="form-group"><label class="form-label">Người phụ trách cấp 1 · Công ty</label>
            ${managerPicker('company')}
          </div>
        </div>
      </div>
      <!-- Projects Management -->
      <div style="display:flex;align-items:center;justify-content:space-between;margin:0 0 12px">
        <h3 style="margin:0;font-size:15px;font-weight:750;color:var(--navy)">Danh sách dự án (${projects.length})</h3>
        ${admin ? `<button class="btn btn-sm btn-primary" data-action="open-create-project">${icon("plus", 14)} Thêm dự án</button>` : ""}
      </div>
      ${
        projects.length
          ? `
            <div class="grid-3 mb-20">
              ${projects
                .map((p) => {
                  const pTasks = allTasks.filter((t) => t.projectId === p.id);
                  const pm = S.computeMetrics(pTasks);
                  const owner = S.getUser(p.ownerId);
                  return `
                    <div class="dept-card">
                      <div style="display:flex;align-items:center;justify-content:space-between">
                        <span class="badge" style="background:#f1f5f9;color:${p.color}">${UI.esc(p.code)}</span>
                        ${admin ? `<button class="btn btn-xs btn-ghost" data-action="open-edit-project" data-project-id="${UI.esc(p.id)}" title="Sửa dự án">${icon("edit",12)}</button><button type="button" class="btn btn-xs btn-ghost" data-org-history-kind="project" data-org-history-id="${UI.esc(p.id)}" title="Lịch sử dự án">${icon("history",12)} Lịch sử</button><button class="btn btn-xs btn-ghost" data-action="delete-project" data-project-id="${UI.esc(p.id)}" title="Xóa dự án">${icon("trash", 12)}</button>` : ""}
                      </div>
                      <strong style="font-size:14px;color:var(--navy)">${UI.esc(p.name)}</strong>
                      <div class="text-xs muted">Phụ trách: ${UI.esc(owner ? owner.name : "Chưa gán")}${p.targetDate ? ` · Hạn ${S.formatDate(p.targetDate)}` : ""}</div>
                      ${UI.progressBar(pm.avgProgress, pm.overdue > 0 ? "overdue" : "progress")}
                      <div style="display:flex;justify-content:space-between;font-size:12px">
                        <span><strong>${pm.total}</strong> việc · <span style="color:#059669;font-weight:600">${pm.completed} HT</span></span>
                        <button class="btn btn-xs btn-secondary" data-action="filter-project" data-project="${UI.esc(p.id)}">Xem việc</button>
                      </div>
                    </div>
                  `;
                })
                .join("")}
            </div>
          `
          : `<div class="card mb-20"><div class="empty-state">${icon("folder", 28)}<h4>Chưa có dự án nào</h4><p>Hãy thêm dự án để theo dõi công việc theo từng chương trình mục tiêu.</p>${admin ? `<button class="btn btn-sm btn-primary mt-8" data-action="open-create-project">${icon("plus", 14)} Thêm dự án đầu tiên</button>` : ""}</div></div>`
      }

      <!-- Departments Management -->
      <div style="display:flex;align-items:center;justify-content:space-between;margin:0 0 12px">
        <h3 style="margin:0;font-size:15px;font-weight:750;color:var(--navy)">Cơ cấu phòng ban (${departments.length})</h3>
        ${admin ? `<button class="btn btn-sm btn-secondary" data-action="open-create-dept">${icon("plus", 14)} Thêm phòng ban</button>` : ""}
      </div>
      <div class="grid-3 mb-20">
        ${departments
          .map((d) => {
            const dTasks = allTasks.filter((t) => t.deptId === d.id);
            const m = S.computeMetrics(dTasks);
            const members = users.filter((u) => u.deptId === d.id);
            return `
              <div class="dept-card">
                <div style="display:flex;align-items:center;justify-content:space-between;gap:8px">
                  <div class="inline-flex">
                    <span style="width:12px;height:12px;border-radius:4px;background:${d.color}"></span>
                    <strong style="font-size:14.5px;color:var(--navy)">${UI.esc(d.name)}</strong>
                  </div>
                  <div class="inline-flex">
                    <span class="badge" style="background:#f1f5f9;color:var(--navy-2)">${UI.esc(d.id)}</span>
                    ${admin ? `<button class="btn btn-xs btn-ghost" data-action="open-edit-dept" data-dept-id="${UI.esc(d.id)}" title="Sửa phòng ban">${icon("edit",12)}</button><button type="button" class="btn btn-xs btn-ghost" data-org-history-kind="department" data-org-history-id="${UI.esc(d.id)}" title="Lịch sử phòng ban">${icon("history",12)} Lịch sử</button><button class="btn btn-xs btn-ghost" data-action="delete-dept" data-dept-id="${UI.esc(d.id)}" title="Xóa phòng ban">${icon("trash", 12)}</button>` : ""}
                  </div>
                </div>
                <div class="text-sm muted" style="min-height:34px">${UI.esc(d.desc || "Phòng ban trực thuộc FUTA Hà Sơn")}</div>
                <div style="padding:9px 10px;background:var(--surface-alt);border-radius:8px;display:grid;gap:6px">
                  <div class="text-xs muted">Người quản lý bộ phận · ${members.length} nhân sự</div>
                  ${managerPicker('dept:' + d.id, d.id)}
                </div>
                ${UI.progressBar(m.avgProgress, m.overdue > 0 ? "overdue" : "progress")}
                <div style="display:flex;align-items:center;justify-content:space-between;font-size:12px">
                  <span><strong>${m.total}</strong> việc · <span style="color:#059669;font-weight:600">${m.completed} HT</span> · <span style="color:${m.overdue > 0 ? "#dc2626" : "var(--text-muted)"};font-weight:600">${m.overdue} trễ</span></span>
                  <button class="btn btn-xs btn-secondary" data-action="filter-dept" data-dept="${UI.esc(d.id)}">Xem việc</button>
                </div>
              </div>
            `;
          })
          .join("")}
      </div>

      <div class="card">
        <div class="card-header">
          <div>
            <h2 class="card-title">${icon("roadmap", 17)} Lộ trình triển khai 5 giai đoạn</h2>
            <p class="card-subtitle">Kế hoạch chuyển đổi số công tác quản trị &amp; điều hành công việc toàn công ty</p>
          </div>
        </div>
        <div class="card-body">
          ${C.ROADMAP_PHASES.map(
            (r) => `
              <div class="roadmap-step">
                <div class="roadmap-num ${r.status === "done" ? "done" : r.status === "active" ? "active" : ""}">0${r.phase}</div>
                <div>
                  <div style="font-weight:700;font-size:14px;color:var(--navy);margin-bottom:3px">${UI.esc(r.title)}</div>
                  <div class="text-sm muted">${UI.esc(r.desc)}</div>
                  <div class="text-xs muted mt-8"><strong>Đơn vị chủ trì:</strong> ${UI.esc(r.owner)} · <strong>Thời gian:</strong> ${UI.esc(r.timeline)}</div>
                </div>
                <div>
                  ${
                    r.status === "done"
                      ? `<span class="badge st-completed">Hoàn thành</span>`
                      : r.status === "active"
                      ? `<span class="badge" style="background:var(--brand-soft);color:var(--brand);border-color:var(--brand-border)">Đang triển khai</span>`
                      : `<span class="badge" style="background:#f1f5f9;color:#475569">Kế hoạch</span>`
                  }
                </div>
              </div>
            `
          ).join("")}
        </div>
      </div>
    `;
  };
})();
