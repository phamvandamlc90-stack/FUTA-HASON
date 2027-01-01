(function () {
  const C = window.FUTA.constants;
  const S = window.FUTA.store;

  function esc(str) {
    return String(str == null ? "" : str)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function statusBadge(statusKey) {
    const meta = C.STATUS_META[statusKey] || C.STATUS_META.pending_confirm;
    return `<span class="badge st-${meta.key}"><span class="badge-dot"></span>${esc(meta.label)}</span>`;
  }

  function priorityBadge(prKey) {
    const meta = C.PRIORITY_META[prKey] || C.PRIORITY_META.medium;
    return `<span class="badge pr-${meta.key}">${esc(meta.label)}</span>`;
  }

  function deptChip(deptId) {
    const d = S.getDept(deptId);
    return `<span class="dept-chip"><span style="width:7px;height:7px;border-radius:99px;background:${d.color}"></span>${esc(d.name)}</span>`;
  }

  function avatarHtml(userId, sizeClass) {
    const u = typeof userId === "object" ? userId : S.getUser(userId);
    if (!u) return `<span class="avatar ${sizeClass || ""}" style="background:#94a3b8">?</span>`;
    return `<span class="avatar ${sizeClass || ""}" style="background:${u.color}" title="${esc(u.name)} — ${esc(u.role)}">${window.FUTA.chatProfile ? window.FUTA.chatProfile.portrait(u) : esc(u.initials)}</span>`;
  }

  function avatarStack(userIds, maxShow) {
    const ids = userIds || [];
    if (!ids.length) return `<span class="muted text-xs">Không có</span>`;
    const limit = maxShow || 3;
    const shown = ids.slice(0, limit).map((id) => avatarHtml(id, "avatar-sm")).join("");
    const extra = ids.length > limit ? `<span class="avatar avatar-sm" style="background:#334155">+${ids.length - limit}</span>` : "";
    return `<span class="avatar-stack">${shown}${extra}</span>`;
  }

  function progressBar(value, statusKey, large) {
    const pct = Math.max(0, Math.min(100, Number(value) || 0));
    let cls = "";
    if (statusKey === "completed") cls = "completed";
    else if (statusKey === "overdue") cls = "overdue";
    else if (statusKey === "pending_review") cls = "review";
    else if (statusKey === "in_progress") cls = "progress";
    return `
      <div class="progress-wrap">
        <div class="progress-bar ${large ? "lg" : ""}">
          <div class="progress-fill ${cls}" style="width:${pct}%"></div>
        </div>
        <span class="progress-text">${pct}%</span>
      </div>
    `;
  }

  function dueLabel(task) {
    if (task.status === "completed") {
      return `<span class="text-sm" style="color:var(--st-completed);font-weight:600">${S.formatDate(task.dueDate)}</span>`;
    }
    const diff = S.diffDaysFromToday(task.dueDate);
    if (diff < 0) {
      return `<span class="text-sm" style="color:var(--st-overdue);font-weight:700">${S.formatDate(task.dueDate)}<br><small>Trễ ${Math.abs(diff)} ngày</small></span>`;
    }
    if (diff === 0) {
      return `<span class="text-sm" style="color:#d97706;font-weight:700">${S.formatDate(task.dueDate)}<br><small>Hạn hôm nay</small></span>`;
    }
    if (diff <= 3) {
      return `<span class="text-sm" style="color:#c2410c;font-weight:600">${S.formatDate(task.dueDate)}<br><small>Còn ${diff} ngày</small></span>`;
    }
    return `<span class="text-sm">${S.formatDate(task.dueDate)}<br><small class="muted">Còn ${diff} ngày</small></span>`;
  }

  // SVG Donut Chart
  function renderDonut(segments, centerValue, centerLabel) {
    const total = segments.reduce((s, x) => s + x.value, 0);
    const radius = 66;
    const stroke = 20;
    const circumference = 2 * Math.PI * radius;
    let offset = 0;

    let arcs = "";
    if (total === 0) {
      arcs = `<circle cx="88" cy="88" r="${radius}" fill="none" stroke="#e2e8f0" stroke-width="${stroke}" />`;
    } else {
      segments.forEach((seg) => {
        if (seg.value <= 0) return;
        const frac = seg.value / total;
        const len = frac * circumference;
        arcs += `<circle cx="88" cy="88" r="${radius}" fill="none" stroke="${seg.color}" stroke-width="${stroke}"
          stroke-dasharray="${len.toFixed(2)} ${circumference.toFixed(2)}"
          stroke-dashoffset="${(-offset).toFixed(2)}"
          transform="rotate(-90 88 88)">
          <title>${esc(seg.label)}: ${seg.value} (${Math.round(frac * 100)}%)</title>
        </circle>`;
        offset += len;
      });
    }

    const legend = segments
      .map((seg) => {
        const pct = total > 0 ? Math.round((seg.value / total) * 100) : 0;
        return `
          <div class="legend-item">
            <div class="legend-left">
              <span class="legend-swatch" style="background:${seg.color}"></span>
              <span>${esc(seg.label)}</span>
            </div>
            <div class="legend-val">${seg.value} <span class="muted" style="font-weight:500">(${pct}%)</span></div>
          </div>
        `;
      })
      .join("");

    return `
      <div class="donut-layout">
        <div class="donut-svg-wrap">
          <svg viewBox="0 0 176 176" width="176" height="176">${arcs}</svg>
          <div class="donut-center">
            <div class="donut-center-val">${esc(centerValue)}</div>
            <div class="donut-center-label">${esc(centerLabel)}</div>
          </div>
        </div>
        <div class="donut-legend">${legend}</div>
      </div>
    `;
  }

  // Horizontal Stacked Bar Chart by Department
  function renderDeptStackedChart(deptStats) {
    if (!deptStats.length) {
      return `<div class="empty-state">Chưa có dữ liệu phòng ban</div>`;
    }
    return `
      <div class="dept-bar-list">
        ${deptStats
          .map((d) => {
            const total = d.total || 1;
            const wDone = (d.completed / total) * 100;
            const wRev = (d.pendingReview / total) * 100;
            const wProg = (d.inProgressNonOverdue / total) * 100;
            const wPend = (d.pendingConfirmNonOverdue / total) * 100;
            const wOver = (d.overdue / total) * 100;
            return `
              <div class="dept-bar-row" data-action="filter-dept" data-dept="${esc(d.id)}" title="Nhấn để xem công việc ${esc(d.name)}">
                <div class="dept-bar-name">${esc(d.name)}</div>
                <div class="stacked-bar">
                  <div class="stacked-seg" style="width:${wDone}%;background:#059669" title="Hoàn thành: ${d.completed}"></div>
                  <div class="stacked-seg" style="width:${wRev}%;background:#d97706" title="Chờ nghiệm thu: ${d.pendingReview}"></div>
                  <div class="stacked-seg" style="width:${wProg}%;background:#0284c7" title="Đang thực hiện: ${d.inProgressNonOverdue}"></div>
                  <div class="stacked-seg" style="width:${wPend}%;background:#6366f1" title="Chờ xác nhận: ${d.pendingConfirmNonOverdue}"></div>
                  <div class="stacked-seg" style="width:${wOver}%;background:#dc2626" title="Quá hạn: ${d.overdue}"></div>
                </div>
                <div class="dept-bar-stat">${d.completed}/${d.total} <span class="muted">(${d.avgProgress}%)</span></div>
              </div>
            `;
          })
          .join("")}
      </div>
      <div style="display:flex;flex-wrap:wrap;gap:12px;margin-top:14px;padding-top:10px;border-top:1px dashed var(--border);font-size:11.5px;color:var(--text-muted)">
        <span class="inline-flex"><span class="legend-swatch" style="background:#059669"></span>Hoàn thành</span>
        <span class="inline-flex"><span class="legend-swatch" style="background:#d97706"></span>Chờ nghiệm thu</span>
        <span class="inline-flex"><span class="legend-swatch" style="background:#0284c7"></span>Đang thực hiện</span>
        <span class="inline-flex"><span class="legend-swatch" style="background:#6366f1"></span>Chờ xác nhận</span>
        <span class="inline-flex"><span class="legend-swatch" style="background:#dc2626"></span>Quá hạn</span>
      </div>
    `;
  }

  // Horizontal Ranking / Bar Chart
  function renderHorizontalBars(items, barColor) {
    if (!items.length) return `<div class="empty-state">Không có dữ liệu</div>`;
    const maxVal = Math.max(...items.map((i) => i.value), 1);
    return `
      <div style="display:flex;flex-direction:column;gap:10px">
        ${items
          .map((item) => {
            const pct = Math.round((item.value / maxVal) * 100);
            const color = item.color || barColor || "var(--brand)";
            return `
              <div>
                <div style="display:flex;justify-content:space-between;font-size:12.5px;margin-bottom:4px">
                  <span style="font-weight:600;color:var(--navy-2)">${esc(item.label)}</span>
                  <span style="font-weight:700;color:var(--navy)">${esc(item.displayValue != null ? item.displayValue : item.value)}</span>
                </div>
                <div class="progress-bar" style="height:9px">
                  <div class="progress-fill" style="width:${pct}%;background:${color}"></div>
                </div>
              </div>
            `;
          })
          .join("")}
      </div>
    `;
  }

  function computeDeptBreakdown(tasks) {
    return S.getDepartments().map((d) => {
      const dTasks = tasks.filter((t) => t.deptId === d.id);
      let completed = 0;
      let pendingReview = 0;
      let inProgressNonOverdue = 0;
      let pendingConfirmNonOverdue = 0;
      let overdue = 0;
      dTasks.forEach((t) => {
        const ds = S.getDisplayStatus(t);
        if (ds === "overdue") overdue++;
        else if (t.status === "completed") completed++;
        else if (t.status === "pending_review") pendingReview++;
        else if (t.status === "in_progress") inProgressNonOverdue++;
        else pendingConfirmNonOverdue++;
      });
      const m = S.computeMetrics(dTasks);
      return {
        id: d.id,
        name: d.name,
        color: d.color,
        total: dTasks.length,
        completed,
        pendingReview,
        inProgressNonOverdue,
        pendingConfirmNonOverdue,
        overdue,
        onTimeRate: m.onTimeRate,
        avgProgress: m.avgProgress
      };
    });
  }

  window.FUTA = window.FUTA || {};
  window.FUTA.ui = {
    esc,
    statusBadge,
    priorityBadge,
    deptChip,
    avatarHtml,
    avatarStack,
    progressBar,
    dueLabel,
    renderDonut,
    renderDeptStackedChart,
    renderHorizontalBars,
    computeDeptBreakdown
  };
})();
