(function () {
  const C = window.FUTA.constants;
  const S = window.FUTA.store;
  const UI = window.FUTA.ui;
  const icon = window.FUTA.icon;

  window.FUTA.views = window.FUTA.views || {};

  window.FUTA.views.renderOverdue = function () {
    const user = S.currentUser();
    const tasks = S.getScopedTasks(user);
    const overdueTasks = tasks
      .filter((t) => S.isTaskOverdue(t))
      .sort((a, b) => a.dueDate.localeCompare(b.dueDate));

    const dueSoonTasks = tasks
      .filter((t) => {
        if (t.status === "completed" || S.isTaskOverdue(t)) return false;
        const diff = S.diffDaysFromToday(t.dueDate);
        return diff >= 0 && diff <= 3;
      })
      .sort((a, b) => a.dueDate.localeCompare(b.dueDate));

    const handlingCount = {};
    const causeCount = {};
    overdueTasks.forEach((t) => {
      const hs = t.delayHandlingStatus || "Chưa xử lý";
      handlingCount[hs] = (handlingCount[hs] || 0) + 1;
      const cause = t.delayCause || "Chưa cập nhật nguyên nhân";
      causeCount[cause] = (causeCount[cause] || 0) + 1;
    });

    const causeItems = Object.entries(causeCount)
      .sort((a, b) => b[1] - a[1])
      .map(([label, value]) => ({ label, value, color: "#dc2626", displayValue: `${value} việc` }));

    const handlingSegments = [
      { label: "Đang khắc phục", value: handlingCount["Đang khắc phục"] || 0, color: "#0284c7" },
      { label: "Chưa xử lý", value: handlingCount["Chưa xử lý"] || 0, color: "#dc2626" },
      { label: "Đã gia hạn / tái lập kế hoạch", value: handlingCount["Đã gia hạn / tái lập kế hoạch"] || 0, color: "#059669" },
      { label: "Chờ Ban lãnh đạo chỉ đạo", value: handlingCount["Chờ Ban lãnh đạo chỉ đạo"] || 0, color: "#d97706" }
    ];

    const avgDelayDays = overdueTasks.length
      ? (
          overdueTasks.reduce((s, t) => s + Math.abs(S.diffDaysFromToday(t.dueDate)), 0) /
          overdueTasks.length
        ).toFixed(1)
      : "0";

    return `
      <div class="kpi-grid">
        <div class="kpi-card" style="--accent:#dc2626;--accent-bg:#fee2e2">
          <div class="kpi-top">
            <span class="kpi-label">Tổng việc quá hạn</span>
            <span class="kpi-icon">${icon("alert")}</span>
          </div>
          <div class="kpi-value" style="color:#dc2626">${overdueTasks.length}</div>
          <div class="kpi-foot">Tự động nhận diện theo thời hạn</div>
        </div>

        <div class="kpi-card" style="--accent:#d97706;--accent-bg:#fef3c7">
          <div class="kpi-top">
            <span class="kpi-label">Sắp đến hạn (≤ 3 ngày)</span>
            <span class="kpi-icon">${icon("clock")}</span>
          </div>
          <div class="kpi-value" style="color:#d97706">${dueSoonTasks.length}</div>
          <div class="kpi-foot">Cần ưu tiên hoàn thành sớm</div>
        </div>

        <div class="kpi-card" style="--accent:#0f172a;--accent-bg:#f1f5f9">
          <div class="kpi-top">
            <span class="kpi-label">Trễ trung bình</span>
            <span class="kpi-icon">${icon("history")}</span>
          </div>
          <div class="kpi-value">${avgDelayDays} <span style="font-size:15px;font-weight:600">ngày</span></div>
          <div class="kpi-foot">Tính trên nhiệm vụ quá hạn</div>
        </div>

        <div class="kpi-card" style="--accent:#0284c7;--accent-bg:#e0f2fe">
          <div class="kpi-top">
            <span class="kpi-label">Chưa xử lý / Chờ chỉ đạo</span>
            <span class="kpi-icon">${icon("flag")}</span>
          </div>
          <div class="kpi-value">${(handlingCount["Chưa xử lý"] || 0) + (handlingCount["Chờ Ban lãnh đạo chỉ đạo"] || 0)}</div>
          <div class="kpi-foot">Cần lãnh đạo/TP can thiệp</div>
        </div>
      </div>

      <div class="grid-2">
        <div class="card">
          <div class="card-header">
            <div>
              <h2 class="card-title">${icon("chart", 16)} Thống kê nguyên nhân chậm tiến độ</h2>
              <p class="card-subtitle">Tổng hợp phục vụ cải tiến quy trình và điều phối nguồn lực</p>
            </div>
          </div>
          <div class="card-body">
            ${overdueTasks.length ? UI.renderHorizontalBars(causeItems, "#dc2626") : `<div class="empty-state">Không có công việc quá hạn</div>`}
          </div>
        </div>

        <div class="card">
          <div class="card-header">
            <div>
              <h2 class="card-title">${icon("target", 16)} Tình trạng xử lý quá hạn</h2>
              <p class="card-subtitle">Theo dõi phản hồi từ Trưởng bộ phận và nhân sự</p>
            </div>
          </div>
          <div class="card-body">
            ${UI.renderDonut(handlingSegments, `${overdueTasks.length}`, "Việc quá hạn")}
          </div>
        </div>
      </div>

      <div class="card mb-20">
        <div class="card-header">
          <div>
            <h2 class="card-title">${icon("alert", 17)} Danh sách công việc quá hạn &amp; gửi cảnh báo</h2>
            <p class="card-subtitle">Hệ thống gửi cảnh báo đến người thực hiện, trưởng bộ phận và cấp quản lý liên quan</p>
          </div>
        </div>
        <div class="table-wrap">
          <table class="data-table">
            <thead>
              <tr>
                <th style="min-width:250px">Công việc</th>
                <th>Phòng ban</th>
                <th>Phụ trách</th>
                <th>Quá hạn</th>
                <th>Bước hiện tại</th>
                <th>Nguyên nhân chậm</th>
                <th>Tình trạng xử lý</th>
                <th style="text-align:right">Hành động</th>
              </tr>
            </thead>
            <tbody>
              ${
                overdueTasks.length
                  ? overdueTasks
                      .map((t) => {
                        const days = Math.abs(S.diffDaysFromToday(t.dueDate));
                        const u = S.getUser(t.assigneeId);
                        const hs = t.delayHandlingStatus || "Chưa xử lý";
                        const hsColor =
                          hs === "Đã gia hạn / tái lập kế hoạch"
                            ? "#059669"
                            : hs === "Đang khắc phục"
                            ? "#0284c7"
                            : hs === "Chờ Ban lãnh đạo chỉ đạo"
                            ? "#d97706"
                            : "#dc2626";
                        return `
                          <tr class="row-overdue clickable-row" data-action="open-task" data-task-id="${UI.esc(t.id)}">
                            <td>
                              <span class="task-code">${UI.esc(t.id)}</span>
                              <span class="task-title-cell">${UI.esc(t.title)}</span>
                              ${t.delayPlan ? `<div class="text-xs muted mt-8" style="margin-top:3px"><strong>Phương án:</strong> ${UI.esc(t.delayPlan)}</div>` : ""}
                            </td>
                            <td>${UI.deptChip(t.deptId)}</td>
                            <td>
                              <div class="inline-flex">
                                ${UI.avatarHtml(t.assigneeId, "avatar-sm")}
                                <span class="text-sm">${UI.esc(u ? u.name : "—")}</span>
                              </div>
                            </td>
                            <td><span class="badge st-overdue">Trễ ${days} ngày</span></td>
                            <td>${UI.statusBadge(t.status)}</td>
                            <td class="text-sm">${UI.esc(t.delayCause || "Chưa cập nhật")}</td>
                            <td><span class="badge" style="background:#f8fafc;border-color:${hsColor};color:${hsColor}">${UI.esc(hs)}</span></td>
                            <td style="text-align:right;white-space:nowrap">
                              <button class="btn btn-xs btn-danger-soft" data-action="send-overdue-alert" data-task-id="${UI.esc(t.id)}" title="Gửi cảnh báo khẩn tới nhân sự, trưởng phòng và BLĐ">
                                ${icon("bell", 12)} Cảnh báo
                              </button>
                            </td>
                          </tr>
                        `;
                      })
                      .join("")
                  : `<tr><td colspan="8"><div class="empty-state"><h4>Tuyệt vời! Không có công việc nào quá hạn.</h4></div></td></tr>`
              }
            </tbody>
          </table>
        </div>
      </div>

      ${
        dueSoonTasks.length
          ? `
          <div class="card">
            <div class="card-header">
              <div>
                <h2 class="card-title">${icon("clock", 16)} Nhiệm vụ sắp đến hạn (trong 3 ngày tới)</h2>
                <p class="card-subtitle">Phát hiện sớm để chủ động đôn đốc trước khi bị trễ hạn</p>
              </div>
            </div>
            <div class="table-wrap">
              <table class="data-table">
                <thead>
                  <tr>
                    <th>Công việc</th>
                    <th>Phòng ban</th>
                    <th>Phụ trách</th>
                    <th>Hạn hoàn thành</th>
                    <th>Tiến độ</th>
                    <th>Trạng thái</th>
                  </tr>
                </thead>
                <tbody>
                  ${dueSoonTasks
                    .map((t) => {
                      const u = S.getUser(t.assigneeId);
                      return `
                        <tr class="clickable-row" data-action="open-task" data-task-id="${UI.esc(t.id)}">
                          <td><span class="task-code">${UI.esc(t.id)}</span> <span class="task-title-cell">${UI.esc(t.title)}</span></td>
                          <td>${UI.deptChip(t.deptId)}</td>
                          <td>${UI.esc(u ? u.name : "—")}</td>
                          <td>${UI.dueLabel(t)}</td>
                          <td style="min-width:120px">${UI.progressBar(t.progress, t.status)}</td>
                          <td>${UI.statusBadge(t.status)}</td>
                        </tr>
                      `;
                    })
                    .join("")}
                </tbody>
              </table>
            </div>
          </div>
          `
          : ""
      }
    `;
  };

  window.FUTA.views.renderChat = function (uiState) {
    const user = S.currentUser();
    const tasks = S.getScopedTasks(user).sort((a, b) => {
      const ac = (a.comments || []).length;
      const bc = (b.comments || []).length;
      if (ac !== bc) return bc - ac;
      return b.id.localeCompare(a.id);
    });

    const activeTaskId = uiState.activeChatTaskId || (tasks[0] && tasks[0].id);
    const activeTask = tasks.find((t) => t.id === activeTaskId) || tasks[0] || null;
    if (activeTask && uiState.activeChatTaskId !== activeTask.id) {
      uiState.activeChatTaskId = activeTask.id;
    }

    const threadHtml = tasks.length
      ? tasks
          .map((t) => {
            const last = (t.comments || [])[t.comments.length - 1];
            const ds = S.getDisplayStatus(t);
            return `
              <div class="chat-thread-item ${activeTask && activeTask.id === t.id ? "active" : ""}" data-action="select-chat-thread" data-task-id="${UI.esc(t.id)}">
                <div style="display:flex;align-items:center;justify-content:space-between;gap:6px;margin-bottom:3px">
                  <span class="task-code">${UI.esc(t.id)}</span>
                  <span class="badge st-${ds}" style="padding:1px 6px;font-size:10px">${UI.esc(C.STATUS_META[ds].label)}</span>
                </div>
                <div style="font-weight:650;font-size:12.5px;color:var(--navy);white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${UI.esc(t.title)}</div>
                <div class="text-xs muted" style="margin-top:3px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">
                  ${last ? `${UI.esc(S.getUser(last.userId)?.name || "")}: ${UI.esc(last.text)}` : "Chưa có trao đổi — nhấn để mở"}
                </div>
              </div>
            `;
          })
          .join("")
      : `<div class="empty-state" style="padding:28px 14px"><p class="text-sm">Chưa có công việc nào để trao đổi.</p></div>`;

    const messagesHtml = activeTask
      ? (activeTask.comments || []).length
        ? activeTask.comments
            .map((c) => {
              const sender = S.getUser(c.userId);
              const isMine = c.userId === user.id;
              const isDir = c.type === "directive";
              return `
                <div class="chat-msg ${isMine ? "mine" : ""} ${isDir ? "directive" : ""}">
                  ${UI.avatarHtml(c.userId, "avatar-sm")}
                  <div class="chat-bubble">
                    <div class="chat-msg-head">
                      <span class="chat-sender">${UI.esc(sender ? sender.name : "Hệ thống")}</span>
                      ${isDir ? `<span class="badge" style="padding:1px 6px;font-size:10px;background:#fef3c7;color:#92400e">Chỉ đạo</span>` : ""}
                      <span class="chat-time">${S.formatDateTime(c.time)}</span>
                    </div>
                    <div>${UI.esc(c.text)}</div>
                  </div>
                </div>
              `;
            })
            .join("")
        : `<div class="empty-state">${icon("chat", 32)}<h4>Chưa có nội dung trao đổi</h4><p>Mọi trao đổi, chỉ đạo và báo cáo gắn với <strong>${UI.esc(activeTask.id)}</strong> sẽ được lưu vết tại đây.</p></div>`
      : `<div class="empty-state">Không có công việc nào trong phạm vi xem</div>`;

    return `
      <div class="chat-hub">
        <div class="chat-hub-sidebar">
          <div style="padding:13px 14px;border-bottom:1px solid var(--border);background:#fff">
            <div style="font-weight:700;font-size:13.5px;color:var(--navy)">Kênh trao đổi theo công việc</div>
            <div class="text-xs muted">${tasks.length} đầu việc đang mở trao đổi</div>
          </div>
          <div class="chat-thread-list">${threadHtml}</div>
        </div>

        <div class="chat-hub-main">
          ${
            activeTask
              ? `
                <div class="chat-hub-header">
                  <div style="min-width:0">
                    <div class="inline-flex" style="margin-bottom:3px">
                      <span class="task-code">${UI.esc(activeTask.id)}</span>
                      ${UI.deptChip(activeTask.deptId)}
                      ${UI.statusBadge(S.getDisplayStatus(activeTask))}
                    </div>
                    <div style="font-weight:750;font-size:15px;color:var(--navy)">${UI.esc(activeTask.title)}</div>
                  </div>
                  <button class="btn btn-sm btn-secondary" data-action="open-task" data-task-id="${UI.esc(activeTask.id)}">
                    Mở chi tiết
                  </button>
                </div>

                <div class="chat-hub-body" id="chatHubMessages">
                  <div class="chat-messages">${messagesHtml}</div>
                </div>

                <form class="chat-hub-footer" data-action="send-hub-chat" data-task-id="${UI.esc(activeTask.id)}">
                  <div style="display:flex;gap:8px;align-items:flex-end">
                    <textarea name="message" class="textarea" style="min-height:46px;max-height:110px" placeholder="Nhập nội dung trao đổi, phối hợp hoặc chỉ đạo cho ${UI.esc(activeTask.id)}..."></textarea>
                    <button type="submit" class="btn btn-primary" style="height:46px">${icon("send", 15)} Gửi</button>
                  </div>
                  <div style="display:flex;justify-content:space-between;align-items:center;margin-top:7px;font-size:12px">
                    <label class="inline-flex muted" style="cursor:pointer">
                      <input type="checkbox" name="isDirective" ${user.tier === 1 ? "checked" : ""} />
                      Gắn nhãn <strong>Chỉ đạo điều hành</strong>
                    </label>
                    <span class="muted">Đang gửi với vai trò: <strong>${UI.esc(user.name)}</strong></span>
                  </div>
                </form>
              `
              : `<div class="empty-state">Chọn một công việc bên trái để trao đổi</div>`
          }
        </div>
      </div>
    `;
  };
})();
