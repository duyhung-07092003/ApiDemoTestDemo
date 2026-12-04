// CheckVAT8 snapshot supplied in the business specification (test DB, 2026-11-18).
// Company SkipVat8 and current server settings are not available to the sandbox.
export function vat8SnapshotWarning(
  pattern: string,
  date: string,
  rates: number[],
  skipVat8 = false,
): string | null {
  if (skipVat8 || !/^[125]/.test(pattern.trim()) || !rates.includes(8))
    return null;
  const day = date || new Date().toISOString().slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || !Number.isFinite(Date.parse(day)))
    return null;
  const periods = [
    ["2022-02-01", "2022-12-31"],
    ["2023-07-01", "2023-12-31"],
    ["2024-01-01", "2026-12-31"],
  ];
  if (periods.some(([from, to]) => day >= from && day <= to)) return null;
  return "Thuế 8% ngoài khoảng CheckVAT8 trong dữ liệu test ngày 18/11/2026 (kết thúc 31/12/2026). API có thể từ chối; cần đối chiếu CheckVAT8 và SkipVat8 thực tế của công ty.";
}
