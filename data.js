(function () {
  const STATUS_META = {
    pending_confirm: {
      key: "pending_confirm",
      label: "Chờ xác nhận",
      color: "#6366f1",
      bg: "#eef2ff"
    },
    in_progress: {
      key: "in_progress",
      label: "Đang thực hiện",
      color: "#0284c7",
      bg: "#e0f2fe"
    },
    pending_review: {
      key: "pending_review",
      label: "Chờ nghiệm thu",
      color: "#d97706",
      bg: "#fef3c7"
    },
    completed: {
      key: "completed",
      label: "Hoàn thành",
      color: "#059669",
      bg: "#d1fae5"
    },
    overdue: {
      key: "overdue",
      label: "Quá hạn",
      color: "#dc2626",
      bg: "#fee2e2"
    }
  };

  const PRIORITY_META = {
    urgent: { key: "urgent", label: "Khẩn cấp", rank: 1 },
    high: { key: "high", label: "Cao", rank: 2 },
    medium: { key: "medium", label: "Trung bình", rank: 3 },
    low: { key: "low", label: "Thấp", rank: 4 }
  };

  const DELAY_CAUSES = [
    "Chờ phối hợp liên phòng ban",
    "Phụ thuộc nhà cung cấp / đối tác",
    "Thiếu nhân lực thực hiện",
    "Thay đổi yêu cầu / phạm vi",
    "Sự cố kỹ thuật / hạ tầng",
    "Chậm phê duyệt hồ sơ",
    "Nguyên nhân khách quan khác"
  ];

  const DELAY_HANDLING_STATUS = [
    "Chưa xử lý",
    "Đang khắc phục",
    "Đã gia hạn / tái lập kế hoạch",
    "Chờ Ban lãnh đạo chỉ đạo"
  ];

  // 9 phòng ban chuẩn của FUTA Hà Sơn (không chứa nhân sự/công việc mẫu)
  const DEFAULT_DEPARTMENTS = [
    { id: "KD", name: "Kinh doanh", color: "#f15a24", desc: "Phát triển đại lý, hợp đồng vận chuyển, doanh thu tuyến" },
    { id: "VH", name: "Vận hành", color: "#0284c7", desc: "Quản lý khai thác tuyến, bến bãi, chất lượng chuyến xe" },
    { id: "DD", name: "Điều độ", color: "#7c3aed", desc: "Điều phối xe, lái xe, lịch chạy xe" },
    { id: "KT", name: "Kỹ thuật", color: "#475569", desc: "Bảo dưỡng, sửa chữa đội xe & thiết bị giám sát" },
    { id: "NS", name: "Nhân sự", color: "#059669", desc: "Tuyển dụng, đào tạo, đánh giá KPI" },
    { id: "KTN", name: "Kế toán", color: "#b45309", desc: "Tài chính, đối soát doanh thu, công nợ & chi phí" },
    { id: "MKT", name: "Marketing", color: "#db2777", desc: "Truyền thông thương hiệu, khuyến mãi, kênh bán vé số" },
    { id: "CNTT", name: "Công nghệ thông tin", color: "#2563eb", desc: "Hệ thống phần mềm, hạ tầng mạng, bảo mật & chuyển đổi số" },
    { id: "CSKH", name: "Chăm sóc khách hàng", color: "#0d9488", desc: "Tổng đài, xử lý khiếu nại, khảo sát hài lòng hành khách" }
  ];

  const AVATAR_COLORS = [
    "#f15a24", "#0284c7", "#7c3aed", "#059669", "#b45309",
    "#db2777", "#2563eb", "#0d9488", "#dc2626", "#334155"
  ];

  const ROADMAP_PHASES = [
    {
      phase: 1,
      title: "Khảo sát quy trình giao việc và quản lý công việc hiện tại",
      status: "done",
      timeline: "Tuần 1 – 2",
      owner: "BLĐ & 9 Trưởng phòng",
      desc: "Phỏng vấn thực tế luồng giao việc, xác nhận, báo cáo và phối hợp liên phòng ban; chuẩn hóa bộ tiêu chí KPI và danh mục trạng thái."
    },
    {
      phase: 2,
      title: "Xây dựng hệ thống, phân quyền và thiết lập danh mục phòng ban, nhân sự",
      status: "active",
      timeline: "Tuần 3 – 6",
      owner: "Phòng CNTT & Nhân sự",
      desc: "Phát triển mô hình quản trị 3 cấp (BLĐ – Trưởng phòng – Nhân viên), phân quyền RBAC, thiết lập 9 phòng ban, tài khoản và luồng cảnh báo quá hạn."
    },
    {
      phase: 3,
      title: "Thí điểm tại một số phòng ban",
      status: "pending",
      timeline: "Tuần 7 – 9",
      owner: "Điều độ, Vận hành, CSKH, CNTT",
      desc: "Vận hành thử nghiệm trên dữ liệu thực tế tại 4 đơn vị nòng cốt, thu thập phản hồi người dùng và tinh chỉnh trải nghiệm."
    },
    {
      phase: 4,
      title: "Đánh giá, điều chỉnh và triển khai toàn công ty",
      status: "pending",
      timeline: "Tuần 10 – 12",
      owner: "Toàn bộ 9 phòng ban",
      desc: "Đào tạo sử dụng, ban hành quy chế bắt buộc cập nhật công việc trên hệ thống, chuyển toàn bộ đầu việc khỏi kênh chat rời rạc."
    },
    {
      phase: 5,
      title: "Hoàn thiện hệ thống báo cáo quản trị và tích hợp dữ liệu",
      status: "pending",
      timeline: "Tuần 13 – 16",
      owner: "Phòng CNTT & Kế toán",
      desc: "Tích hợp API với phần mềm bán vé, GPS đội xe, HRM và kế toán để tự động hóa báo cáo điều hành thời gian thực cho Ban lãnh đạo."
    }
  ];

  function dateOffset(days) {
    const d = new Date();
    d.setHours(0, 0, 0, 0);
    d.setDate(d.getDate() + days);
    const yyyy = d.getFullYear();
    const mm = String(d.getMonth() + 1).padStart(2, "0");
    const dd = String(d.getDate()).padStart(2, "0");
    return `${yyyy}-${mm}-${dd}`;
  }

  window.FUTA = window.FUTA || {};
  window.FUTA.constants = {
    STATUS_META,
    PRIORITY_META,
    DELAY_CAUSES,
    DELAY_HANDLING_STATUS,
    DEFAULT_DEPARTMENTS,
    AVATAR_COLORS,
    ROADMAP_PHASES
  };
  window.FUTA.utils = {
    dateOffset
  };
})();
