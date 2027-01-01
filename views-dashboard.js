(function () {
  const S = window.FUTA.store;
  const UI = window.FUTA.ui;
  const icon = window.FUTA.icon;

  window.FUTA.views = window.FUTA.views || {};

  window.FUTA.views.renderDashboard = function () {
    const user = S.currentUser();
    const tasks = S.getScopedTasks(user);
    const projects = S.getProjects();
    const users = S.getUsers();
    const m = S.computeMetrics(tasks);

    const countDisplay = { pending_confirm: 0, in_progress: 0, pending_review: 0, completed: 0, overdue: 0 };
    tasks.forEach((t) => {
      const ds = S.getDisplayStatus(t);
      countDisplay[ds] = (countDisplay[ds] || 0) + 1;
    });

    const donutSegments = [
      { label: "Hoàn thành", value: countDisplay.completed, color: "#059669" },
      { label: "Đang thực hiện", value: countDisplay.in_progress, color: "#0284c7" },
      { label: "Chờ nghiệm thu", value: countDisplay.pending_review, color: "#d97706" },
      { label: "Chờ xác nhận", value: countDisplay.pending_confirm, color: "#6366f1" },
      { label: "Quá hạn", value: countDisplay.overdue, color: "#dc2626" }
    ];

    const deptBreakdown = UI.computeDeptBreakdown(tasks);
    const visibleDepts = user.tier === 1 || user.isAdmin ? deptBreakdown : deptBreakdown.filter((d) => d.total > 0);

    const projectCards = projects.length
      ? projects
          .map((p) => {
            const pTasks = tasks.filter((t) => t.projectId === p.id);
            const pm = S.computeMetrics(pTasks);
            const owner = S.getUser(p.ownerId);
            return `
              <div style="padding:12px 14px;border:1px solid var(--border);border-radius:10px;background:var(--surface-alt);cursor:pointer" data-action="filter-project" data-project="${UI.esc(p.id)}">
                <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:6px">
                  <span class="badge" style="background:#fff;border-color:var(--border);color:${p.color}">${UI.esc(p.code)}</span>
                  <span class="text-xs muted">${pm.completed}/${pm.total} hoàn thành</span>
                </div>
                <div style="font-weight:700;font-size:13px;color:var(--navy);margin-bottom:8px;line-height:1.35">${UI.esc(p.name)}</div>
                ${UI.progressBar(pm.avgProgress, pm.overdue > 0 ? "overdue" : pm.completionRate === 100 && pm.total > 0 ? "completed" : "progress")}
                <div style="display:flex;align-items:center;justify-content:space-between;margin-top:8px;font-size:11.5px;color:var(--text-muted)">
                  <span class="inline-flex">${owner ? UI.avatarHtml(owner, "avatar-sm") : ""} ${UI.esc(owner ? owner.name : "Chưa gán")}</span>
                  ${pm.overdue > 0 ? `<span style="color:#dc2626;font-weight:700">${pm.overdue} quá hạn</span>` : p.targetDate ? `<span>Hạn ${S.formatDate(p.targetDate)}</span>` : ""}
                </div>
              </div>
            `;
          })
          .join("")
      : `<div style="grid-column:1/-1;padding:20px" class="empty-state">
          ${icon("folder", 28)}
          <h4>Chưa có dự án nào</h4>
          <p>Quản trị viên có thể tạo dự án mới để gom nhóm và theo dõi tiến độ theo chương trình.</p>
          ${S.isAdmin(user) ? `<button class="btn btn-sm btn-secondary mt-8" data-action="go-view" data-view="org">${icon("plus", 14)} Quản lý phòng ban &amp; dự án</button>` : ""}
        </div>`;

    const attentionTasks = [...tasks]
      .filter((t) => t.status !== "completed")
      .sort((a, b) => {
        const ao = S.isTaskOverdue(a) ? 0 : a.status === "pending_review" ? 1 : 2;
        const bo = S.isTaskOverdue(b) ? 0 : b.status === "pending_review" ? 1 : 2;
        if (ao !== bo) return ao - bo;
        return (a.dueDate || "").localeCompare(b.dueDate || "");
      })
      .slice(0, 7);

    const tierLabel =
      user.tier === 1
        ? "Cấp 1 — Ban lãnh đạo"
        : user.tier === 2
        ? `Cấp 2 — Trưởng bộ phận (${S.getDept(user.deptId).name})`
        : `Cấp 3 — Nhân viên (${S.getDept(user.deptId).name})`;

    const showOnboardingBanner = tasks.length === 0 || (S.isAdmin(user) && users.length <= 1);

    return `
      <div class="callout callout-brand" style="justify-content:space-between;align-items:center;flex-wrap:wrap">
        <div class="inline-flex">
          ${icon("shield", 16)}
          <span>Xin chào <strong>${UI.esc(user.name)}</strong> — <strong>${UI.esc(tierLabel)}</strong></span>
        </div>
        <div class="inline-flex">
          ${S.isAdmin(user) ? `<button class="btn btn-xs btn-secondary" data-action="go-view" data-view="users">${icon("userPlus", 13)} Tài khoản (${users.length})</button>` : ""}
          <button class="btn btn-xs btn-secondary" data-action="go-view" data-view="reports">${icon("chart", 13)} Báo cáo</button>
          <button class="btn btn-xs btn-primary" data-action="go-view" data-view="overdue">${icon("alert", 13)} Quá hạn (${m.overdue})</button>
        </div>
      </div>

      ${
        showOnboardingBanner
          ? `
            <div class="card mb-20" style="border-color:var(--brand-border);background:linear-gradient(135deg,#fff 0%,#fff7f2 100%)">
              <div class="card-body" style="display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:14px">
                <div>
                  <div style="font-size:15.5px;font-weight:750;color:var(--navy);margin-bottom:4px">Hệ thống sẵn sàng vận hành (dữ liệu sạch 100%)</div>
                  <div class="text-sm muted">Bắt đầu bằng việc tạo tài khoản cho nhân sự các phòng ban, tạo dự án và giao nhiệm vụ đầu tiên.</div>
                </div>
                <div class="inline-flex" style="flex-wrap:wrap">
                  ${S.isAdmin(user) ? `<button class="btn btn-sm btn-secondary" data-action="open-create-user">${icon("userPlus", 14)} Tạo tài khoản nhân sự</button>` : ""}
                  <button class="btn btn-sm btn-secondary" data-action="open-create-project">${icon("folder", 14)} Tạo dự án</button>
                  <button class="btn btn-sm btn-primary" data-action="open-create-modal">${icon("plus", 14)} Giao việc đầu tiên</button>
                </div>
              </div>
            </div>
          `
          : ""
      }

      <!-- 7 Executive KPI Cards -->
      <div class="kpi-grid-7">
        <div class="kpi-card clickable" style="--accent:#0f172a;--accent-bg:#f1f5f9" data-action="go-tasks-status" data-status="all">
          <div class="kpi-top">
            <span class="kpi-label">Tổng số công việc</span>
            <span class="kpi-icon">${icon("tasks")}</span>
          </div>
          <div class="kpi-value">${m.total}</div>
          <div class="kpi-foot">Tiến độ TB: <strong>${m.avgProgress}%</strong></div>
        </div>

        <div class="kpi-card clickable" style="--accent:#6366f1;--accent-bg:#eef2ff" data-action="go-tasks-status" data-status="pending_confirm">
          <div class="kpi-top">
            <span class="kpi-label">Chờ xác nhận</span>
            <span class="kpi-icon">${icon("clock")}</span>
          </div>
          <div class="kpi-value">${m.pendingConfirm}</div>
          <div class="kpi-foot">Chưa tiếp nhận</div>
        </div>

        <div class="kpi-card clickable" style="--accent:#0284c7;--accent-bg:#e0f2fe" data-action="go-tasks-status" data-status="in_progress">
          <div class="kpi-top">
            <span class="kpi-label">Đang thực hiện</span>
            <span class="kpi-icon">${icon("zap")}</span>
          </div>
          <div class="kpi-value">${m.inProgress}</div>
          <div class="kpi-foot">Đang triển khai</div>
        </div>

        <div class="kpi-card clickable" style="--accent:#d97706;--accent-bg:#fef3c7" data-action="go-tasks-status" data-status="pending_review">
          <div class="kpi-top">
            <span class="kpi-label">Chờ nghiệm thu</span>
            <span class="kpi-icon">${icon("checkCircle")}</span>
          </div>
          <div class="kpi-value">${m.pendingReview}</div>
          <div class="kpi-foot">Cần quản lý duyệt</div>
        </div>

        <div class="kpi-card clickable" style="--accent:#059669;--accent-bg:#d1fae5" data-action="go-tasks-status" data-status="completed">
          <div class="kpi-top">
            <span class="kpi-label">Đã hoàn thành</span>
            <span class="kpi-icon">${icon("award")}</span>
          </div>
          <div class="kpi-value">${m.completed}</div>
          <div class="kpi-foot">Tỷ lệ HT: <strong>${m.completionRate}%</strong></div>
        </div>

        <div class="kpi-card clickable" style="--accent:#dc2626;--accent-bg:#fee2e2" data-action="go-view" data-view="overdue">
          <div class="kpi-top">
            <span class="kpi-label">Công việc quá hạn</span>
            <span class="kpi-icon">${icon("alert")}</span>
          </div>
          <div class="kpi-value" style="color:${m.overdue > 0 ? "#dc2626" : "var(--navy)"}">${m.overdue}</div>
          <div class="kpi-foot">${m.overdue > 0 ? "Cần đôn đốc ngay" : "Không có việc trễ"}</div>
        </div>

        <div class="kpi-card clickable" style="--accent:#f15a24;--accent-bg:#fff1eb" data-action="go-view" data-view="reports">
          <div class="kpi-top">
            <span class="kpi-label">Đúng hạn</span>
            <span class="kpi-icon">${icon("trendUp")}</span>
          </div>
          <div class="kpi-value" style="color:var(--brand)">${m.onTimeRate}%</div>
          <div class="kpi-foot">${m.completedOnTime}/${m.completed + m.overdue || 0} đúng SLA</div>
        </div>
      </div>

      <!-- Charts Row -->
      <div class="grid-3-2">
        <div class="card">
          <div class="card-header">
            <div>
              <h2 class="card-title">${icon("chart", 17)} Tiến độ theo phòng ban</h2>
              <p class="card-subtitle">Nhấn vào phòng ban để lọc nhanh danh sách nhiệm vụ</p>
            </div>
            <button class="btn btn-sm btn-ghost" data-action="go-view" data-view="org">Xem phòng ban</button>
          </div>
          <div class="card-body">
            ${UI.renderDeptStackedChart(visibleDepts)}
          </div>
        </div>

        <div class="card">
          <div class="card-header">
            <div>
              <h2 class="card-title">${icon("target", 17)} Phân bổ trạng thái công việc</h2>
              <p class="card-subtitle">Tự động tách biệt các nhiệm vụ quá hạn</p>
            </div>
          </div>
          <div class="card-body">
            ${UI.renderDonut(donutSegments, `${m.total}`, "Tổng công việc")}
          </div>
        </div>
      </div>

      <!-- Projects Progress -->
      <div class="card mb-20">
        <div class="card-header">
          <div>
            <h2 class="card-title">${icon("folder", 17)} Tiến độ theo dự án (${projects.length})</h2>
            <p class="card-subtitle">Các dự án và chương trình đang triển khai</p>
          </div>
          <div class="inline-flex">
            ${S.isAdmin(user) ? `<button class="btn btn-sm btn-secondary" data-action="open-create-project">${icon("plus", 14)} Tạo dự án</button>` : ""}
            <button class="btn btn-sm btn-ghost" data-action="go-tasks-status" data-status="all">Xem tất cả việc</button>
          </div>
        </div>
        <div class="card-body">
          <div class="grid-3" style="margin-bottom:0">
            ${projectCards}
          </div>
        </div>
      </div>

      <!-- Priority Attention Table -->
      <div class="card">
        <div class="card-header">
          <div>
            <h2 class="card-title">${icon("flag", 17)} Công việc cần điều hành / xử lý ngay</h2>
            <p class="card-subtitle">Ưu tiên hiển thị việc quá hạn, chờ nghiệm thu và sắp đến hạn</p>
          </div>
          <button class="btn btn-sm btn-primary" data-action="open-create-modal">${icon("plus", 14)} Giao việc mới</button>
        </div>
        <div class="table-wrap">
          <table class="data-table">
            <thead>
              <tr>
                <th>Nhiệm vụ</th>
                <th>Phòng ban</th>
                <th>Phụ trách</th>
                <th>Hạn hoàn thành</th>
                <th>Ưu tiên</th>
                <th>Trạng thái</th>
                <th style="min-width:125px">Tiến độ</th>
              </tr>
            </thead>
            <tbody>
              ${
                attentionTasks.length
                  ? attentionTasks
                      .map((t) => {
                        const ds = S.getDisplayStatus(t);
                        const u = S.getUser(t.assigneeId);
                        return `
                          <tr class="clickable-row ${ds === "overdue" ? "row-overdue" : ""}" data-action="open-task" data-task-id="${UI.esc(t.id)}">
                            <td>
                              <span class="task-code">${UI.esc(t.id)}</span>
                              <span class="task-title-cell">${UI.esc(t.title)}</span>
                            </td>
                            <td>${UI.deptChip(t.deptId)}</td>
                            <td>
                              <div class="inline-flex">
                                ${UI.avatarHtml(t.assigneeId, "avatar-sm")}
                                <span style="font-weight:500">${UI.esc(u ? u.name : "—")}</span>
                              </div>
                            </td>
                            <td>${UI.dueLabel(t)}</td>
                            <td>${UI.priorityBadge(t.priority)}</td>
                            <td>${UI.statusBadge(ds)}</td>
                            <td>${UI.progressBar(t.progress, ds)}</td>
                          </tr>
                        `;
                      })
                      .join("")
                  : `<tr><td colspan="7"><div class="empty-state">${icon("tasks", 30)}<h4>Chưa có công việc nào</h4><p>Nhấn <strong>Giao việc mới</strong> để bắt đầu quản lý công việc thực tế.</p></div></td></tr>`
              }
            </tbody>
          </table>
        </div>
      </div>
    `;
  };
})();
