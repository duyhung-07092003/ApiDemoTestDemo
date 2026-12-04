export type CancelInvoiceInput = { ikey: string; pattern: string };

export const initialCancelInvoice: CancelInvoiceInput = {
  ikey: "INV-0001",
  pattern: "",
};

export function buildCancelInvoiceBody(input: CancelInvoiceInput) {
  return {
    Ikey: input.ikey.trim(),
    ...(input.pattern.trim() ? { Pattern: input.pattern.trim() } : {}),
  };
}

export function cancelInvoiceIssues(input: CancelInvoiceInput) {
  return input.ikey.trim() ? [] : [{ field: "ikey" as const, message: "Ikey không được bỏ trống" }];
}

export function cancelInvoiceWarnings(input: CancelInvoiceInput) {
  const warnings: string[] = [];
  if (input.pattern.trim() && input.pattern.trim().length !== 7)
    warnings.push("Pattern thường gồm 7 ký tự, ví dụ 1C26TAA.");
  return warnings;
}

export type CancelInvoiceOutcome = "cancelled" | "replaced" | "unknown";

export function cancelInvoiceOutcome(body: string): CancelInvoiceOutcome {
  let response: unknown;
  try { response = JSON.parse(body); } catch { return "unknown"; }
  if (!response || typeof response !== "object" || Array.isArray(response)) return "unknown";
  const record = response as Record<string, unknown>;
  if (Number(record.Status) !== 2) return "unknown";
  const data = record.Data;
  if (data == null) return "cancelled";
  if (typeof data === "object" && !Array.isArray(data)) {
    const invoiceNumbers = (data as Record<string, unknown>).KeyInvoiceNo;
    if (invoiceNumbers && typeof invoiceNumbers === "object" && !Array.isArray(invoiceNumbers) && Object.keys(invoiceNumbers).length > 0) return "replaced";
  }
  return "unknown";
}

