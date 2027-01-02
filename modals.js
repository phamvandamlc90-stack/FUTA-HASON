(function () {
  const C = window.FUTA.constants;
  const S = window.FUTA.store;
  const UI = window.FUTA.ui;
  const icon = window.FUTA.icon;

  function renderTaskDrawer(taskId, activeTab) {
    const t = S.getState().tasks.find((x) => x.id === taskId);
    if (!t) return "";
    const user = S.currentUser();
    const ds = S.getDisplayStatus(t);
    const tab = activeTab || "overview";
    const isOverdue = S.isTaskOverdue(t);
    const canEdit = S.canEditTask(t, user);
    const canDelete = S.canDeleteTask(t, user);
    const canReview = S.canReviewTask(t, user);

    let bodyHtml = "";

    if (tab === "overview") {
      bodyHtml = `
        ${
          isOverdue
            ? `
              <div class="overdue-box">
                <div class="overdue-box-title">${icon("alert", 16)} Công việc đã quá hạn ${Math.abs(S.diffDaysFromToday(t.dueDate))} ngày</div>
                <form data-action="save-delay-info" data-task-id="${UI.esc(t.id)}" class="form-grid" style="gap:9px">
                  <div class="form-group">
                    <label class="form-label text-xs">Nguyên nhân chậm tiến độ</label>
                    <select name="delayCause" class="select" style="padding:6px 9px;font-size:12.5px">
                      <option value="">-- Chọn nguyên nhân --</option>
                      ${C.DELAY_CAUSES.map((dc) => `<option value="${UI.esc(dc)}" ${t.delayCause === dc ? "selected" : ""}>${UI.esc(dc)}</option>`).join("")}
                    </select>
                  </div>
                  <div class="form-group">
                    <label class="form-label text-xs">Tình trạng xử lý</label>
                    <select name="delayHandlingStatus" class="select" style="padding:6px 9px;font-size:12.5px">
                      ${C.DELAY_HANDLING_STATUS.map((hs) => `<option value="${UI.esc(hs)}" ${(t.delayHandlingStatus || "Chưa xử lý") === hs ? "selected" : ""}>${UI.esc(hs)}</option>`).join("")}
                    </select>
                  </div>
                  <div class="form-group full">
                    <label class="form-label text-xs">Phương án khắc phục / cam kết</label>
                    <input name="delayPlan" class="input" style="padding:6px 9px;font-size:12.5px" value="${UI.esc(t.delayPlan || "")}" placeholder="Nhập phương án xử lý hoặc thời điểm hoàn thành dự kiến..." />
                  </div>
                  <div class="form-group full" style="flex-direction:row;justify-content:flex-end;gap:8px">
                    <button type="button" class="btn btn-xs btn-danger-soft" data-action="send-overdue-alert" data-task-id="${UI.esc(t.id)}">${icon("bell", 12)} Gửi cảnh báo</button>
                    <button type="submit" class="btn btn-xs btn-danger">Lưu giải trình</button>
                  </div>
                </form>
              </div>
            `
            : ""
        }

        <div class="detail-section">
          <h4 class="detail-section-title">Nội dung yêu cầu</h4>
          <p style="margin:0;color:var(--navy-2);white-space:pre-line">${UI.esc(t.description || "Không có mô tả bổ sung.")}</p>
        </div>

        <div class="detail-section">
          <h4 class="detail-section-title">Kết quả đầu ra cần đạt</h4>
          <div class="deliverable-box">${UI.esc(t.deliverable || "Chưa quy định kết quả đầu ra cụ thể.")}</div>
        </div>

        <div class="detail-section">
          <h4 class="detail-section-title">Thông tin điều hành</h4>
          <div class="meta-grid">
            <div>
              <div class="meta-item-label">Phòng ban phụ trách</div>
              <div class="meta-item-val">${UI.deptChip(t.deptId)}</div>
            </div>
            <div>
              <div class="meta-item-label">Dự án</div>
              <div class="meta-item-val">${UI.esc(S.getProject(t.projectId)?.name || "Nhiệm vụ thường xuyên")}</div>
            </div>
            <div>
              <div class="meta-item-label">Người giao việc</div>
              <div class="meta-item-val">${UI.avatarHtml(t.assignerId, "avatar-sm")} ${UI.esc(S.getUser(t.assignerId)?.name || "—")}</div>
            </div>
            <div>
              <div class="meta-item-label">Người thực hiện chính</div>
              <div class="meta-item-val">${UI.avatarHtml(t.assigneeId, "avatar-sm")} ${UI.esc(S.getUser(t.assigneeId)?.name || "—")}</div>
            </div>
            <div>
              <div class="meta-item-label">Người nghiệm thu</div>
              <div class="meta-item-val">${UI.avatarHtml(t.reviewerId, "avatar-sm")} ${UI.esc(S.getUser(t.reviewerId)?.name || "—")}</div>
            </div>
            <div>
              <div class="meta-item-label">Người phối hợp</div>
              <div class="meta-item-val">
                ${
                  (t.collaboratorIds || []).length
                    ? t.collaboratorIds
                        .map((id) => `<span class="inline-flex text-xs" style="background:#fff;border:1px solid var(--border);padding:2px 6px;border-radius:99px">${UI.esc(S.getUser(id)?.name || "")}</span>`)
                        .join("")
                    : `<span class="muted text-sm">Không có</span>`
                }
              </div>
            </div>
            <div>
              <div class="meta-item-label">Thời gian bắt đầu</div>
              <div class="meta-item-val">${S.formatDate(t.startDate)}</div>
            </div>
            <div>
              <div class="meta-item-label">Thời hạn hoàn thành</div>
              <div class="meta-item-val" style="${isOverdue ? "color:#dc2626" : ""}">${S.formatDate(t.dueDate)}</div>
            </div>
          </div>
        </div>

        ${
          t.status !== "completed"
            ? `
              <div class="detail-section">
                <h4 class="detail-section-title">Cập nhật tiến độ thực hiện</h4>
                <form data-action="update-progress" data-task-id="${UI.esc(t.id)}" style="background:var(--surface-alt);border:1px solid var(--border);border-radius:10px;padding:13px">
                  <div style="display:flex;align-items:center;gap:12px;margin-bottom:8px">
                    <input type="range" name="progress" min="0" max="100" step="5" value="${t.progress || 0}" style="flex:1;accent-color:var(--brand)" oninput="this.nextElementSibling.textContent=this.value+'%'" />
                    <strong style="min-width:42px;text-align:right;font-size:15px;color:var(--brand)">${t.progress || 0}%</strong>
                  </div>
                  <input type="text" name="note" class="input mb-12" placeholder="Ghi chú báo cáo tiến độ (tùy chọn)..." />
                  <div style="display:flex;justify-content:flex-end;gap:8px;flex-wrap:wrap">
                    <button type="submit" class="btn btn-sm btn-secondary">Lưu tiến độ</button>
                    ${
                      t.status !== "pending_review"
                        ? `<button type="button" class="btn btn-sm btn-warning" data-action="submit-review" data-task-id="${UI.esc(t.id)}">${icon("checkCircle", 14)} Gửi nghiệm thu</button>`
                        : ""
                    }
                  </div>
                </form>
              </div>
            `
            : `<div class="callout callout-info">${icon("checkCircle", 16)} Công việc đã được nghiệm thu hoàn thành ngày <strong>${S.formatDate(t.completedAt)}</strong>.</div>`
        }

        <div class="detail-section">
          <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:8px">
            <h4 class="detail-section-title" style="margin:0">Tài liệu &amp; tệp đính kèm (${(t.attachments || []).length})</h4>
            <label class="btn btn-xs btn-secondary" style="cursor:pointer">
              ${icon("paperclip", 12)} Thêm tệp
              <input type="file" hidden data-action="upload-attachment" data-task-id="${UI.esc(t.id)}" />
            </label>
          </div>
          <div class="att-list">
            ${
              (t.attachments || []).length
                ? t.attachments
                    .map(
                      (a) => `
                        <div class="att-item">
                          <div class="att-name">${icon("fileText", 15)} <span>${UI.esc(a.name)}</span></div>
                          <span class="text-xs muted">${UI.esc(a.size || "")} · ${UI.esc(a.addedBy || "")}</span>
                        </div>
                      `
                    )
                    .join("")
                : `<div class="text-sm muted">Chưa có tài liệu đính kèm.</div>`
            }
          </div>
        </div>
      `;
    } else if (tab === "chat") {
      bodyHtml = `
        <div class="chat-messages">
          ${
            (t.comments || []).length
              ? t.comments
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
              : `<div class="empty-state">${icon("chat", 30)}<h4>Chưa có trao đổi nào</h4><p>Hãy bắt đầu trao đổi hoặc chỉ đạo công việc trực tiếp tại đây.</p></div>`
          }
        </div>

        <form class="chat-composer" data-action="send-drawer-chat" data-task-id="${UI.esc(t.id)}">
          <textarea name="message" class="textarea" placeholder="Nhập nội dung trao đổi, phản hồi hoặc chỉ đạo điều hành..."></textarea>
          <div style="display:flex;align-items:center;justify-content:space-between;gap:10px">
            <label class="inline-flex text-xs muted" style="cursor:pointer">
              <input type="checkbox" name="isDirective" ${user.tier === 1 ? "checked" : ""} />
              Đánh dấu là chỉ đạo điều hành
            </label>
            <button type="submit" class="btn btn-sm btn-primary">${icon("send", 14)} Gửi trao đổi</button>
          </div>
        </form>
      `;
    } else if (tab === "history") {
      const history = [...(t.history || [])].reverse();
      bodyHtml = `
        <div class="timeline">
          ${history
            .map(
              (h) => `
                <div class="timeline-item">
                  <div style="font-weight:600;color:var(--navy)">${UI.esc(h.text)}</div>
                  <div class="timeline-time">${S.formatDateTime(h.time)}</div>
                </div>
              `
            )
            .join("")}
        </div>
      `;
    }

    return `
      <div class="drawer-header">
        <div style="min-width:0">
          <div class="inline-flex" style="flex-wrap:wrap;gap:6px">
            <span class="task-code">${UI.esc(t.id)}</span>
            ${UI.statusBadge(ds)}
            ${UI.priorityBadge(t.priority)}
          </div>
          <h2 class="drawer-title">${UI.esc(t.title)}</h2>
        </div>
        <button class="icon-btn" data-action="close-drawer" aria-label="Đóng">${icon("close", 18)}</button>
      </div>

      <div class="drawer-tabs">
        <button class="drawer-tab ${tab === "overview" ? "active" : ""}" data-action="drawer-tab" data-tab="overview">
          ${icon("fileText", 14)} Chi tiết &amp; Tiến độ
        </button>
        <button class="drawer-tab ${tab === "chat" ? "active" : ""}" data-action="drawer-tab" data-tab="chat">
          ${icon("chat", 14)} Trao đổi (${(t.comments || []).length})
        </button>
        <button class="drawer-tab ${tab === "history" ? "active" : ""}" data-action="drawer-tab" data-tab="history">
          ${icon("history", 14)} Lịch sử (${(t.history || []).length})
        </button>
      </div>

      <div class="drawer-body">${bodyHtml}</div>

      <div class="drawer-footer">
        <div class="inline-flex" style="flex-wrap:wrap">
          ${canEdit ? `<button class="btn btn-sm btn-secondary" data-action="open-edit-modal" data-task-id="${UI.esc(t.id)}">${icon("edit", 13)} Sửa</button>` : ""}
          ${canDelete ? `<button class="btn btn-sm btn-danger-soft" data-action="delete-task" data-task-id="${UI.esc(t.id)}">${icon("trash", 13)} Xóa</button>` : ""}
          ${t.status !== "completed" && user.tier <= 2 ? `<button class="btn btn-sm btn-ghost" data-action="request-update" data-task-id="${UI.esc(t.id)}">${icon("bell", 13)} Yêu cầu cập nhật</button>` : ""}
        </div>

        <div class="inline-flex" style="flex-wrap:wrap">
          ${
            t.status === "pending_confirm"
              ? `<button class="btn btn-sm btn-primary" data-action="confirm-task" data-task-id="${UI.esc(t.id)}">${icon("check", 14)} Xác nhận tiếp nhận</button>`
              : ""
          }
          ${
            t.status === "pending_review" && canReview
              ? `
                <button class="btn btn-sm btn-danger-soft" data-action="return-task" data-task-id="${UI.esc(t.id)}">Yêu cầu bổ sung</button>
                <button class="btn btn-sm btn-success" data-action="approve-task" data-task-id="${UI.esc(t.id)}">${icon("checkCircle", 14)} Nghiệm thu hoàn thành</button>
              `
              : ""
          }
          ${
            t.status === "in_progress"
              ? `<button class="btn btn-sm btn-warning" data-action="submit-review" data-task-id="${UI.esc(t.id)}">${icon("checkCircle", 14)} Gửi nghiệm thu</button>`
              : ""
          }
        </div>
      </div>
    `;
  }

  function renderTaskFormModal(taskId) {
    const existing = taskId ? S.getState().tasks.find((t) => t.id === taskId) : null;
    const u = S.currentUser();
    const departments = S.getDepartments();
    const projects = S.getProjects();
    const users = S.getUsers();
    const defaultDept = existing ? existing.deptId : u.deptId === "BLD" ? departments[0]?.id || "VH" : u.deptId;
    const defaultStart = existing ? existing.startDate : S.todayStr();
    const defaultDue = existing ? existing.dueDate : window.FUTA.utils.dateOffset(7);

    return `
      <div class="modal-header">
        <h3 class="modal-title">${existing ? `Chỉnh sửa nhiệm vụ ${UI.esc(existing.id)}` : "Tạo &amp; giao nhiệm vụ mới"}</h3>
        <button class="icon-btn" data-action="close-modal" aria-label="Đóng">${icon("close", 18)}</button>
      </div>

      <form data-action="submit-task-form" data-edit-id="${existing ? UI.esc(existing.id) : ""}">
        <div class="modal-body">
          <div class="form-grid">
            <div class="form-group full">
              <label class="form-label">Tên công việc <span class="req">*</span></label>
              <input name="title" class="input" required value="${UI.esc(existing ? existing.title : "")}" placeholder="Nhập tên công việc cần giao..." />
            </div>

            <div class="form-group full">
              <label class="form-label">Nội dung yêu cầu chi tiết</label>
              <textarea name="description" class="textarea" placeholder="Mô tả rõ phạm vi công việc, yêu cầu chất lượng, lưu ý phối hợp...">${UI.esc(existing ? existing.description : "")}</textarea>
            </div>

            <div class="form-group">
              <label class="form-label">Phòng ban phụ trách <span class="req">*</span></label>
              <select name="deptId" class="select" required>
                ${departments.map((d) => `<option value="${d.id}" ${defaultDept === d.id ? "selected" : ""}>${UI.esc(d.name)}</option>`).join("")}
              </select>
            </div>

            <div class="form-group">
              <label class="form-label">Dự án / Chương trình</label>
              <select name="projectId" class="select">
                <option value="">-- Nhiệm vụ thường xuyên --</option>
                ${projects.map((p) => `<option value="${p.id}" ${(existing?.projectId || "") === p.id ? "selected" : ""}>${UI.esc(p.code)} — ${UI.esc(p.name)}</option>`).join("")}
              </select>
            </div>

            <div class="form-group">
              <label class="form-label">Cá nhân phụ trách chính <span class="req">*</span></label>
              <select name="assigneeId" class="select" required>
                ${users
                  .map(
                    (x) =>
                      `<option value="${x.id}" ${(existing?.assigneeId || u.id) === x.id ? "selected" : ""}>${UI.esc(x.name)} — ${UI.esc(x.role)}</option>`
                  )
                  .join("")}
              </select>
            </div>

            <div class="form-group">
              <label class="form-label">Người nghiệm thu</label>
              <select name="reviewerId" class="select">
                ${users
                  .map(
                    (x) =>
                      `<option value="${x.id}" ${(existing?.reviewerId || u.id) === x.id ? "selected" : ""}>${UI.esc(x.name)} — ${UI.esc(x.role)}</option>`
                  )
                  .join("")}
              </select>
            </div>

            <div class="form-group">
              <label class="form-label">Thời gian bắt đầu <span class="req">*</span></label>
              <input type="date" name="startDate" class="input" required value="${UI.esc(defaultStart)}" />
            </div>

            <div class="form-group">
              <label class="form-label">Thời hạn hoàn thành <span class="req">*</span></label>
              <input type="date" name="dueDate" class="input" required value="${UI.esc(defaultDue)}" />
            </div>

            <div class="form-group">
              <label class="form-label">Mức độ ưu tiên</label>
              <select name="priority" class="select">
                ${Object.values(C.PRIORITY_META)
                  .map((pr) => `<option value="${pr.key}" ${(existing?.priority || "high") === pr.key ? "selected" : ""}>${UI.esc(pr.label)}</option>`)
                  .join("")}
              </select>
            </div>

            <div class="form-group">
              <label class="form-label">Tài liệu đính kèm (tùy chọn)</label>
              <input type="file" name="attachment" class="input" style="padding:5px 8px" multiple />
            </div>

            <div class="form-group full">
              <label class="form-label">Người phối hợp thực hiện</label>
              <div style="display:flex;flex-wrap:wrap;gap:6px;padding:8px;border:1px solid var(--border);border-radius:8px;max-height:110px;overflow-y:auto;background:var(--surface-alt)">
                ${users
                  .map((x) => {
                    const checked = (existing?.collaboratorIds || []).includes(x.id);
                    return `
                      <label class="inline-flex text-xs" style="background:#fff;border:1px solid var(--border);padding:4px 8px;border-radius:99px;cursor:pointer">
                        <input type="checkbox" name="collaborators" value="${x.id}" ${checked ? "checked" : ""} />
                        ${UI.esc(x.name)} (${UI.esc(x.deptId)})
                      </label>
                    `;
                  })
                  .join("")}
              </div>
            </div>

            <div class="form-group full">
              <label class="form-label">Kết quả đầu ra cần đạt</label>
              <textarea name="deliverable" class="textarea" style="min-height:60px" placeholder="Ví dụ: Biên bản nghiệm thu có chữ ký xác nhận, báo cáo Excel tổng hợp số liệu...">${UI.esc(existing ? existing.deliverable : "")}</textarea>
            </div>
            ${existing ? '' : `<div class="form-group full">
              <label class="inline-flex"><input type="checkbox" name="recurring"> Lặp lại công việc hàng tháng</label>
              <small class="muted">Ngày hạn đầu tiên là ngày lặp hàng tháng. Tháng thiếu ngày này sẽ dùng ngày cuối tháng.</small>
              <label class="form-label">Nhắc trước hạn (ngày)</label>
              <input type="number" name="leadDays" class="input" min="0" max="30" value="3" />
            </div>`}
          </div>
        </div>

        <div class="modal-footer">
          <button type="button" class="btn btn-secondary" data-action="close-modal">Hủy</button>
          <button type="submit" class="btn btn-primary">${existing ? "Lưu thay đổi" : `${icon("plus", 14)} Giao việc ngay`}</button>
        </div>
      </form>
    `;
  }

  function renderUserFormModal(userId) {
    const existing = userId ? S.getUser(userId) : null;
    const departments = S.getDepartments();
    return `
      <div class="modal-header">
        <h3 class="modal-title">${existing ? "Chỉnh sửa tài khoản" : "Tạo tài khoản &amp; mật khẩu mới"}</h3>
        <button class="icon-btn" data-action="close-modal" aria-label="Đóng">${icon("close", 18)}</button>
      </div>
      <form data-action="submit-user-form" data-edit-user-id="${existing ? UI.esc(existing.id) : ""}">
        <div class="modal-body">
          <div class="form-grid">
            <div class="form-group full">
              <label class="form-label">Họ và tên <span class="req">*</span></label>
              <input name="name" class="input" required value="${UI.esc(existing ? existing.name : "")}" placeholder="Ví dụ: Nguyễn Văn An" />
            </div>
            <div class="form-group full">
              <label class="form-label">Số điện thoại</label>
              <input type="tel" name="phone" class="input" maxlength="30" value="${UI.esc(existing?.phone || '')}" placeholder="Nhập số điện thoại" />
            </div>

            ${
              !existing
                ? `
                  <div class="form-group">
                    <label class="form-label">Tên đăng nhập / Email <span class="req">*</span></label>
                    <input name="username" class="input" required placeholder="an.nv hoặc an.nv@futahason.vn" autocomplete="off" />
                  </div>
                  <div class="form-group">
                    <label class="form-label">Mật khẩu khởi tạo <span class="req">*</span></label>
                    <input type="password" name="password" class="input" required minlength="6" placeholder="Tối thiểu 6 ký tự" autocomplete="new-password" />
                  </div>
                `
                : ""
            }

            <div class="form-group">
              <label class="form-label">Chức danh</label>
              <input name="role" class="input" value="${UI.esc(existing ? existing.role : "")}" placeholder="Ví dụ: Trưởng phòng Điều độ" />
            </div>

            <div class="form-group">
              <label class="form-label">Cấp quản trị <span class="req">*</span></label>
              <select name="tier" class="select">
                <option value="1" ${existing?.tier === 1 ? "selected" : ""}>Cấp 1 — Ban lãnh đạo / Quản trị</option>
                <option value="2" ${existing?.tier === 2 ? "selected" : ""}>Cấp 2 — Trưởng phòng / Bộ phận</option>
                <option value="3" ${!existing || existing?.tier === 3 ? "selected" : ""}>Cấp 3 — Nhân viên thực hiện</option>
              </select>
            </div>

            <div class="form-group full">
              <label class="form-label">Phòng ban</label>
              <select name="deptId" class="select">
                <option value="BLD" ${existing?.deptId === "BLD" ? "selected" : ""}>Ban lãnh đạo</option>
                ${departments.map((d) => `<option value="${d.id}" ${existing?.deptId === d.id ? "selected" : ""}>${UI.esc(d.name)}</option>`).join("")}
              </select>
            </div>
          </div>
        </div>
        <div class="modal-footer">
          <button type="button" class="btn btn-secondary" data-action="close-modal">Hủy</button>
          <button type="submit" class="btn btn-primary">${existing ? "Lưu thay đổi" : `${icon("userPlus", 14)} Tạo tài khoản`}</button>
        </div>
      </form>
    `;
  }

  function renderChangePasswordModal() {
    return `
      <div class="modal-header">
        <h3 class="modal-title">${icon("key", 16)} Đổi mật khẩu cá nhân</h3>
        <button class="icon-btn" data-action="close-modal" aria-label="Đóng">${icon("close", 18)}</button>
      </div>
      <form data-action="submit-change-password">
        <div class="modal-body">
          <div class="form-grid" style="grid-template-columns:1fr">
            <div class="form-group">
              <label class="form-label">Mật khẩu hiện tại <span class="req">*</span></label>
              <input type="password" name="currentPassword" class="input" required autocomplete="current-password" />
            </div>
            <div class="form-group">
              <label class="form-label">Mật khẩu mới <span class="req">*</span></label>
              <input type="password" name="newPassword" class="input" required minlength="6" placeholder="Tối thiểu 6 ký tự" autocomplete="new-password" />
            </div>
            <div class="form-group">
              <label class="form-label">Nhập lại mật khẩu mới <span class="req">*</span></label>
              <input type="password" name="confirmPassword" class="input" required minlength="6" autocomplete="new-password" />
            </div>
          </div>
        </div>
        <div class="modal-footer">
          <button type="button" class="btn btn-secondary" data-action="close-modal">Hủy</button>
          <button type="submit" class="btn btn-primary">Cập nhật mật khẩu</button>
        </div>
      </form>
    `;
  }

  function renderResetPasswordModal(userId) {
    const target = S.getUser(userId);
    if (!target) return "";
    return `
      <div class="modal-header">
        <h3 class="modal-title">${icon("key", 16)} Đặt lại mật khẩu cho ${UI.esc(target.name)}</h3>
        <button class="icon-btn" data-action="close-modal" aria-label="Đóng">${icon("close", 18)}</button>
      </div>
      <form data-action="submit-reset-password" data-user-id="${UI.esc(target.id)}">
        <div class="modal-body">
          <div class="callout callout-info">${icon("info", 15)} Tài khoản: <strong>${UI.esc(target.username)}</strong></div>
          <div class="form-grid" style="grid-template-columns:1fr">
            <div class="form-group">
              <label class="form-label">Mật khẩu mới <span class="req">*</span></label>
              <input type="password" name="newPassword" class="input" required minlength="6" placeholder="Tối thiểu 6 ký tự" autocomplete="new-password" />
            </div>
            <div class="form-group">
              <label class="form-label">Xác nhận mật khẩu mới <span class="req">*</span></label>
              <input type="password" name="confirmPassword" class="input" required minlength="6" autocomplete="new-password" />
            </div>
          </div>
        </div>
        <div class="modal-footer">
          <button type="button" class="btn btn-secondary" data-action="close-modal">Hủy</button>
          <button type="submit" class="btn btn-primary">Đặt lại mật khẩu</button>
        </div>
      </form>
    `;
  }

  function renderProjectFormModal() {
    const users = S.getUsers();
    return `
      <div class="modal-header">
        <h3 class="modal-title">${icon("folder", 16)} Tạo dự án mới</h3>
        <button class="icon-btn" data-action="close-modal" aria-label="Đóng">${icon("close", 18)}</button>
      </div>
      <form data-action="submit-project-form">
        <div class="modal-body">
          <div class="form-grid">
            <div class="form-group">
              <label class="form-label">Mã dự án <span class="req">*</span></label>
              <input name="code" class="input" required placeholder="Ví dụ: CĐS-ĐĐ" />
            </div>
            <div class="form-group">
              <label class="form-label">Hạn mục tiêu</label>
              <input type="date" name="targetDate" class="input" />
            </div>
            <div class="form-group full">
              <label class="form-label">Tên dự án <span class="req">*</span></label>
              <input name="name" class="input" required placeholder="Ví dụ: Chuyển đổi số điều độ tuyến HN – LC – Sapa" />
            </div>
            <div class="form-group full">
              <label class="form-label">Người phụ trách</label>
              <select name="ownerId" class="select">
                ${users.map((u) => `<option value="${u.id}">${UI.esc(u.name)} — ${UI.esc(u.role)}</option>`).join("")}
              </select>
            </div>
          </div>
        </div>
        <div class="modal-footer">
          <button type="button" class="btn btn-secondary" data-action="close-modal">Hủy</button>
          <button type="submit" class="btn btn-primary">Tạo dự án</button>
        </div>
      </form>
    `;
  }

  function renderDeptFormModal() {
    return `
      <div class="modal-header">
        <h3 class="modal-title">${icon("org", 16)} Thêm phòng ban mới</h3>
        <button class="icon-btn" data-action="close-modal" aria-label="Đóng">${icon("close", 18)}</button>
      </div>
      <form data-action="submit-dept-form">
        <div class="modal-body">
          <div class="form-grid">
            <div class="form-group">
              <label class="form-label">Mã phòng ban <span class="req">*</span></label>
              <input name="id" class="input" required placeholder="Ví dụ: HCNS" />
            </div>
            <div class="form-group">
              <label class="form-label">Tên phòng ban <span class="req">*</span></label>
              <input name="name" class="input" required placeholder="Ví dụ: Hành chính tổng hợp" />
            </div>
            <div class="form-group full">
              <label class="form-label">Mô tả chức năng</label>
              <input name="desc" class="input" placeholder="Chức năng, nhiệm vụ chính của phòng ban..." />
            </div>
          </div>
        </div>
        <div class="modal-footer">
          <button type="button" class="btn btn-secondary" data-action="close-modal">Hủy</button>
          <button type="submit" class="btn btn-primary">Thêm phòng ban</button>
        </div>
      </form>
    `;
  }

  function renderRoadmapModal() {
    return `
      <div class="modal-header">
        <h3 class="modal-title">${icon("roadmap", 17)} Định hướng &amp; Lộ trình triển khai (5 Giai đoạn)</h3>
        <button class="icon-btn" data-action="close-modal" aria-label="Đóng">${icon("close", 18)}</button>
      </div>
      <div class="modal-body">
        ${C.ROADMAP_PHASES.map(
          (r) => `
            <div class="roadmap-step">
              <div class="roadmap-num ${r.status === "done" ? "done" : r.status === "active" ? "active" : ""}">0${r.phase}</div>
              <div>
                <div style="font-weight:700;font-size:13.5px;color:var(--navy);margin-bottom:3px">${UI.esc(r.title)}</div>
                <div class="text-sm muted">${UI.esc(r.desc)}</div>
                <div class="text-xs muted" style="margin-top:5px"><strong>Chủ trì:</strong> ${UI.esc(r.owner)} · <strong>Dự kiến:</strong> ${UI.esc(r.timeline)}</div>
              </div>
              <div>
                ${
                  r.status === "done"
                    ? `<span class="badge st-completed">Hoàn thành</span>`
                    : r.status === "active"
                    ? `<span class="badge" style="background:var(--brand-soft);color:var(--brand)">Đang thực hiện</span>`
                    : `<span class="badge" style="background:#f1f5f9;color:#475569">Kế hoạch</span>`
                }
              </div>
            </div>
          `
        ).join("")}
      </div>
      <div class="modal-footer">
        <button type="button" class="btn btn-primary" data-action="close-modal">Đóng</button>
      </div>
    `;
  }

  window.FUTA.modals = {
    renderTaskDrawer,
    renderTaskFormModal,
    renderUserFormModal,
    renderChangePasswordModal,
    renderResetPasswordModal,
    renderProjectFormModal,
    renderDeptFormModal,
    renderRoadmapModal
  };
})();
