(function () {
  const C = window.FUTA.constants;
  const S = window.FUTA.store;
  const UI = window.FUTA.ui;
  const icon = window.FUTA.icon;

  window.FUTA.views = window.FUTA.views || {};

  function applyTaskFilters(list, filters) {
    const q = (filters.search || "").trim().toLowerCase();
    return list.filter((t) => {
      const ds = S.getDisplayStatus(t);
      if (filters.status && filters.status !== "all") {
        if (filters.status === "overdue") {
          if (ds !== "overdue") return false;
        } else if (t.status !== filters.status) {
          return false;
        }
      }
      if (filters.dept && filters.dept !== "all" && t.deptId !== filters.dept) return false;
      if (filters.project && filters.project !== "all" && t.projectId !== filters.project) return false;
      if (filters.priority && filters.priority !== "all" && t.priority !== filters.priority) return false;
      if (q) {
        const assignee = S.getUser(t.assigneeId)?.name || "";
        const deptName = S.getDept(t.deptId).name || "";
        const haystack = `${t.id} ${t.title} ${t.description} ${assignee} ${deptName}`.toLowerCase();
        if (!haystack.includes(q)) return false;
      }
      return true;
    });
  }

  function sortTasks(list, sortBy) {
    const copy = [...list];
    if (sortBy === "priority") {
      copy.sort((a, b) => (C.PRIORITY_META[a.priority]?.rank || 9) - (C.PRIORITY_META[b.priority]?.rank || 9));
    } else if (sortBy === "progress") {
      copy.sort((a, b) => (b.progress || 0) - (a.progress || 0));
    } else if (sortBy === "newest") {
      copy.sort((a, b) => b.id.localeCompare(a.id));
    } else {
      // due_asc with overdue first
      copy.sort((a, b) => {
        const ad = a.status === "completed" ? 1 : 0;
        const bd = b.status === "completed" ? 1 : 0;
        if (ad !== bd) return ad - bd;
        return (a.dueDate || "").localeCompare(b.dueDate || "");
      });
    }
    return copy;
  }

  function renderTableView(tasks) {
    if (!tasks.length) {
      return `
        <div class="card">
          <div class="empty-state">
            ${icon("tasks", 34)}
            <h4>Không tìm thấy công việc phù hợp</h4>
            <p>Thử thay đổi bộ lọc tìm kiếm hoặc tạo nhiệm vụ mới.</p>
            <button class="btn btn-primary btn-sm mt-8" data-action="open-create-modal">${icon("plus", 14)} Giao việc mới</button>
          </div>
        </div>
      `;
    }

    return `
      <div class="card">
        <div class="table-wrap">
          <table class="data-table">
            <thead>
              <tr>
                <th style="min-width:290px">Tên công việc / Dự án</th>
                <th>Phòng ban</th>
                <th>Người phụ trách</th>
                <th>Phối hợp</th>
                <th>Hạn HT</th>
                <th>Ưu tiên</th>
                <th>Trạng thái</th>
                <th style="min-width:120px">Tiến độ</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              ${tasks
                .map((t) => {
                  const ds = S.getDisplayStatus(t);
                  const u = S.getUser(t.assigneeId);
                  const proj = S.getProject(t.projectId);
                  return `
                    <tr class="clickable-row ${ds === "overdue" ? "row-overdue" : ""}" data-action="open-task" data-task-id="${UI.esc(t.id)}">
                      <td>
                        <div style="display:flex;align-items:center;gap:7px">
                          <span class="task-code">${UI.esc(t.id)}</span>
                          ${proj ? `<span class="badge" style="padding:1px 6px;font-size:10.5px;background:#f1f5f9;color:${proj.color}">${UI.esc(proj.code)}</span>` : ""}
                        </div>
                        <span class="task-title-cell">${UI.esc(t.title)}</span>
                        <div class="task-sub-meta">
                          ${(t.attachments || []).length ? `<span class="inline-flex">${icon("paperclip", 12)} ${t.attachments.length} tệp</span>` : ""}
                          ${(t.comments || []).length ? `<span class="inline-flex">${icon("chat", 12)} ${t.comments.length} trao đổi</span>` : ""}
                        </div>
                      </td>
                      <td>${UI.deptChip(t.deptId)}</td>
                      <td>
                        <div class="inline-flex">
                          ${UI.avatarHtml(t.assigneeId, "avatar-sm")}
                          <span class="text-sm" style="font-weight:600">${UI.esc(u ? u.name : "—")}</span>
                        </div>
                      </td>
                      <td>${UI.avatarStack(t.collaboratorIds, 3)}</td>
                      <td>${UI.dueLabel(t)}</td>
                      <td>${UI.priorityBadge(t.priority)}</td>
                      <td>${UI.statusBadge(ds)}</td>
                      <td>${UI.progressBar(t.progress, ds)}</td>
                      <td style="text-align:right;white-space:nowrap">
                        <button class="btn btn-xs btn-secondary" data-action="open-task" data-task-id="${UI.esc(t.id)}">Chi tiết</button>
                      </td>
                    </tr>
                  `;
                })
                .join("")}
            </tbody>
          </table>
        </div>
      </div>
    `;
  }

  function renderKanbanView(tasks) {
    const columns = [
      { key: "pending_confirm", label: "Chờ xác nhận", color: "#6366f1" },
      { key: "in_progress", label: "Đang thực hiện", color: "#0284c7" },
      { key: "pending_review", label: "Chờ nghiệm thu", color: "#d97706" },
      { key: "overdue", label: "Quá hạn", color: "#dc2626" },
      { key: "completed", label: "Hoàn thành", color: "#059669" }
    ];

    return `
      <div class="kanban-board">
        ${columns
          .map((col) => {
            const colTasks = tasks.filter((t) => S.getDisplayStatus(t) === col.key);
            return `
              <div class="kanban-col">
                <div class="kanban-col-head">
                  <div class="kanban-col-title">
                    <span class="kanban-dot" style="background:${col.color}"></span>
                    ${UI.esc(col.label)}
                  </div>
                  <span class="kanban-count">${colTasks.length}</span>
                </div>
                ${
                  colTasks.length
                    ? colTasks
                        .map((t) => {
                          const ds = S.getDisplayStatus(t);
                          return `
                            <div class="kanban-card ${ds === "overdue" ? "overdue" : ""}" data-action="open-task" data-task-id="${UI.esc(t.id)}">
                              <div class="kanban-card-top">
                                <span class="task-code">${UI.esc(t.id)}</span>
                                ${UI.priorityBadge(t.priority)}
                              </div>
                              <div class="kanban-card-title">${UI.esc(t.title)}</div>
                              <div style="margin-bottom:8px">${UI.deptChip(t.deptId)}</div>
                              ${UI.progressBar(t.progress, ds)}
                              <div class="kanban-card-meta">
                                ${UI.avatarHtml(t.assigneeId, "avatar-sm")}
                                <span class="inline-flex" style="gap:8px">
                                  ${(t.comments || []).length ? `<span class="inline-flex" style="gap:3px">${icon("chat", 12)}${t.comments.length}</span>` : ""}
                                  <span style="${ds === "overdue" ? "color:#dc2626;font-weight:700" : ""}">${S.formatDate(t.dueDate)}</span>
                                </span>
                              </div>
                            </div>
                          `;
                        })
                        .join("")
                    : `<div class="muted text-xs" style="text-align:center;padding:24px 8px">Chưa có nhiệm vụ</div>`
                }
              </div>
            `;
          })
          .join("")}
      </div>
    `;
  }

  window.FUTA.views.renderTasks = function (uiState) {
    const user = S.currentUser();
    const baseTasks = S.getScopedTasks(user);
    const m = S.computeMetrics(baseTasks);
    const f = uiState.taskFilters;

    const filtered = sortTasks(applyTaskFilters(baseTasks, f), f.sort);

    const statusPills = [
      { key: "all", label: "Tất cả", count: m.total },
      { key: "pending_confirm", label: "Chờ xác nhận", count: m.pendingConfirm },
      { key: "in_progress", label: "Đang thực hiện", count: m.inProgress },
      { key: "pending_review", label: "Chờ nghiệm thu", count: m.pendingReview },
      { key: "completed", label: "Hoàn thành", count: m.completed },
      { key: "overdue", label: "Quá hạn", count: m.overdue }
    ];

    return `
      <div class="status-pills">
        ${statusPills
          .map(
            (p) => `
              <button class="status-pill ${f.status === p.key ? "active" : ""}" data-action="task-status-pill" data-status="${p.key}">
                ${UI.esc(p.label)}
                <span class="pill-count">${p.count}</span>
              </button>
            `
          )
          .join("")}
      </div>

      <div class="toolbar">
        <div class="filter-row">
          <select class="select" id="filterDept" data-filter="dept">
            <option value="all">Tất cả phòng ban</option>
            ${S.getDepartments().map((d) => `<option value="${d.id}" ${f.dept === d.id ? "selected" : ""}>${UI.esc(d.name)}</option>`).join("")}
          </select>

          <select class="select" id="filterProject" data-filter="project">
            <option value="all">Tất cả dự án</option>
            ${S.getProjects().map((p) => `<option value="${p.id}" ${f.project === p.id ? "selected" : ""}>${UI.esc(p.code)} — ${UI.esc(p.name)}</option>`).join("")}
          </select>

          <select class="select" id="filterPriority" data-filter="priority">
            <option value="all">Mọi mức ưu tiên</option>
            ${Object.values(C.PRIORITY_META).map((pr) => `<option value="${pr.key}" ${f.priority === pr.key ? "selected" : ""}>${UI.esc(pr.label)}</option>`).join("")}
          </select>

          <select class="select" id="filterSort" data-filter="sort">
            <option value="due_asc" ${f.sort === "due_asc" ? "selected" : ""}>Sắp xếp: Hạn hoàn thành</option>
            <option value="priority" ${f.sort === "priority" ? "selected" : ""}>Sắp xếp: Ưu tiên cao nhất</option>
            <option value="progress" ${f.sort === "progress" ? "selected" : ""}>Sắp xếp: Tiến độ cao nhất</option>
            <option value="newest" ${f.sort === "newest" ? "selected" : ""}>Sắp xếp: Mới tạo nhất</option>
          </select>

          ${
            f.dept !== "all" || f.project !== "all" || f.priority !== "all" || f.status !== "all" || f.search
              ? `<button class="btn btn-sm btn-ghost" data-action="reset-task-filters">${icon("close", 13)} Xóa lọc</button>`
              : ""
          }
        </div>

        <div class="inline-flex">
          <span class="text-sm muted"><strong>${filtered.length}</strong> công việc</span>
          <div class="segmented">
            <button class="${uiState.taskViewMode === "list" ? "active" : ""}" data-action="task-mode" data-mode="list">
              ${icon("list", 14)} Danh sách
            </button>
            <button class="${uiState.taskViewMode === "kanban" ? "active" : ""}" data-action="task-mode" data-mode="kanban">
              ${icon("kanban", 14)} Bảng Kanban
            </button>
          </div>
        </div>
      </div>

      ${uiState.taskViewMode === "kanban" ? renderKanbanView(filtered) : renderTableView(filtered)}
    `;
  };

  window.FUTA.views.renderMyTasks = function (uiState) {
    const user = S.currentUser();
    const allTasks = S.getState().tasks;

    const assignedToMe = allTasks.filter((t) => t.assigneeId === user.id);
    const collaborating = allTasks.filter((t) => (t.collaboratorIds || []).includes(user.id));
    const delegatedByMe = allTasks.filter((t) => t.assignerId === user.id);
    const teamTasks = allTasks.filter((t) => t.deptId === user.deptId || (user.tier === 1 && t.assignerId === user.id));

    const tab = uiState.myTaskTab || "assigned";
    let list = assignedToMe;
    if (tab === "collab") list = collaborating;
    else if (tab === "delegated") list = delegatedByMe;
    else if (tab === "team") list = teamTasks;

    const m = S.computeMetrics(assignedToMe);

    return `
      <div class="card mb-16">
        <div class="card-body" style="display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:14px">
          <div class="inline-flex" style="gap:12px">
            ${UI.avatarHtml(user, "avatar-lg")}
            <div>
              <div style="font-size:16px;font-weight:750;color:var(--navy)">${UI.esc(user.name)}</div>
              <div class="text-sm muted">${UI.esc(user.role)} · ${UI.esc(S.getDept(user.deptId).name)} · ${UI.esc(user.email)}</div>
            </div>
          </div>
          <div style="display:flex;gap:18px;flex-wrap:wrap">
            <div><div class="text-xs muted">Được giao trực tiếp</div><div style="font-size:20px;font-weight:800;color:var(--navy)">${assignedToMe.length}</div></div>
            <div><div class="text-xs muted">Chờ xác nhận</div><div style="font-size:20px;font-weight:800;color:#6366f1">${m.pendingConfirm}</div></div>
            <div><div class="text-xs muted">Đang thực hiện</div><div style="font-size:20px;font-weight:800;color:#0284c7">${m.inProgress}</div></div>
            <div><div class="text-xs muted">Quá hạn</div><div style="font-size:20px;font-weight:800;color:#dc2626">${m.overdue}</div></div>
            <div><div class="text-xs muted">Đúng hạn</div><div style="font-size:20px;font-weight:800;color:var(--brand)">${m.onTimeRate}%</div></div>
          </div>
        </div>
      </div>

      <div class="toolbar">
        <div class="segmented">
          <button class="${tab === "assigned" ? "active" : ""}" data-action="my-task-tab" data-tab="assigned">
            Việc của tôi (${assignedToMe.length})
          </button>
          <button class="${tab === "collab" ? "active" : ""}" data-action="my-task-tab" data-tab="collab">
            Phối hợp (${collaborating.length})
          </button>
          <button class="${tab === "delegated" ? "active" : ""}" data-action="my-task-tab" data-tab="delegated">
            Đã giao (${delegatedByMe.length})
          </button>
          <button class="${tab === "team" ? "active" : ""}" data-action="my-task-tab" data-tab="team">
            Công việc nhóm (${teamTasks.length})
          </button>
        </div>

        <button class="btn btn-sm btn-primary" data-action="open-create-modal">${icon("plus", 14)} Giao việc mới</button>
      </div>

      ${renderTableView(sortTasks(list, "due_asc"))}
    `;
  };
})();
