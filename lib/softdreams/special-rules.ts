export function isNewVehicleExtra(extra: string): boolean {
  try {
    const value = JSON.parse(extra);
    return (
      !!value &&
      typeof value === "object" &&
      ["LTSan", "TTTSan", "XXu"].some((key) => Object.hasOwn(value, key))
    );
  } catch {
    return false;
  }
}

export function specialProductIssues(
  type: string,
  feature: string,
  extra: string,
): string[] {
  const issues: string[] = [];
  let obj: Record<string, unknown> | null = null;
  try {
    const parsed = JSON.parse(extra);
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed))
      obj = parsed;
  } catch {
    /* Văn bản hợp lệ với dòng thường. */
  }
  const carKeys = [
    "SKhung",
    "SMay",
    "LTSan",
    "TTTSan",
    "XXu",
    "SSPKTCLXXuong",
    "SGCNATKThuat",
    "MNSXuat",
    "TLTSDKy",
    "NSXuat",
    "TTMai",
    "TNHieu",
    "KLXe",
    "TTLVHCSuat",
    "TTai",
    "SCNgoi",
    "SBKSoat",
  ];
  const transport = ["BKSPTVChuyen"];
  const ecommerce = ["TNGHang", "DCNGHang", "MSTNGHang", "MDDNGHang"];
  if (
    obj &&
    [...carKeys, ...transport, ...ecommerce].some((key) =>
      Object.hasOwn(obj!, key),
    ) &&
    (type === "0" || feature !== "5")
  )
    issues.push("Extra có key đặc trưng nhưng Feature/loại dải không phù hợp.");
  if (feature !== "5") return issues;
  if (type === "0")
    return [...issues, "Feature 5 chỉ dùng trên dải hàng hóa đặc trưng."];
  if (!obj)
    return [...issues, "Extra đặc trưng phải là JSON object có dữ liệu."];
  const data = obj;
  const required = (key: string, max: number) => {
    const value = String(data[key] ?? "").trim();
    if (!value || value.length > max)
      issues.push("Extra." + key + " bắt buộc, tối đa " + max + " ký tự.");
  };
  const allowed = type === "1" ? carKeys : type === "2" ? transport : ecommerce;
  if (
    Object.keys(data).some(
      (key) =>
        [...carKeys, ...transport, ...ecommerce].includes(key) &&
        !allowed.includes(key),
    )
  )
    issues.push("Extra chứa key hàng hóa đặc trưng của loại dải khác.");
  if (type === "1") {
    required("SKhung", 50);
    required("SMay", 50);
    if (["LTSan", "TTTSan", "XXu"].some((key) => Object.hasOwn(data, key))) {
      if (!["1", "2"].includes(String(data.LTSan)))
        issues.push("Extra.LTSan cần 1 hoặc 2.");
      for (const key of ["TTTSan", "XXu"])
        if (!["0", "1"].includes(String(data[key])))
          issues.push("Extra." + key + " cần 0 hoặc 1.");
      const conditional = [
        ...(String(data.XXu) === "0"
          ? ["SSPKTCLXXuong"]
          : String(data.XXu) === "1"
            ? ["SGCNATKThuat"]
            : []),
        ...(String(data.TTTSan) === "1"
          ? [
              "MNSXuat",
              "TLTSDKy",
              "NSXuat",
              "TTMai",
              "TNHieu",
              "KLXe",
              "TTLVHCSuat",
              "TTai",
              "SCNgoi",
              "SBKSoat",
            ]
          : []),
      ];
      for (const key of conditional)
        if (!String(data[key] ?? "").trim())
          issues.push("Extra." + key + " bắt buộc theo TTTSan/XXu.");
      {
        // The API stops its optional-field chain at the first absent field.
        for (const [key, max] of [
          ["SGCNATKThuat", 200],
          ["SSPKTCLXXuong", 200],
          ["MNSXuat", 2],
          ["TLTSDKy", 200],
          ["NSXuat", 4],
          ["TTMai", 300],
          ["TNHieu", 200],
          ["KLXe", 50],
          ["TTLVHCSuat", 10],
          ["TTai", 10],
          ["SCNgoi", 4],
          ["SBKSoat", 20],
        ] as const) {
          if (!Object.hasOwn(data, key)) break;
          const value = String(data[key] ?? "");
          if (value.trim().length > max)
            issues.push("Extra." + key + " tối đa " + max + " ký tự.");
          if (
            key === "NSXuat" &&
            (!/^\d{4}$/.test(value) ||
              Number(value) < 1901 ||
              Number(value) > new Date().getFullYear() + 1)
          )
            issues.push("Extra.NSXuat từ 1901 đến năm hiện tại + 1.");
          if (key === "TTai" && value && !/^\d{1,7}(?:\.\d{1,2})?$/.test(value))
            issues.push("Extra.TTai tối đa 7 số nguyên và 2 số thập phân.");
          if (key === "SCNgoi" && value && !/^\d{1,4}$/.test(value))
            issues.push("Extra.SCNgoi cần 1–4 chữ số.");
        }
      }
    }
  } else if (type === "2") required("BKSPTVChuyen", 200);
  else ecommerce.forEach((key) => required(key, 200));
  return issues;
}
