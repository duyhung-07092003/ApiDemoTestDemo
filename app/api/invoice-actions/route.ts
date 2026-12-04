import { SOFTDREAMS_APIS } from "@/lib/softdreams/endpoints";
import { softdreamsEndpoint } from "@/lib/softdreams/config.server";
import { createAuthen } from "@/lib/softdreams/auth.server";
import { isSameRequestOrigin } from "@/lib/softdreams/request-origin";
import { validateInvoiceBatch } from "@/lib/softdreams/invoice-batch";
import { issueBody, issueInvoiceIssues, type IssueInvoice, type VatMode } from "@/lib/softdreams/import-and-issue";
import { buildReplacementBody, initialReplacement, replacementIssues, type ReplacementOptions } from "@/lib/softdreams/replacement-invoice";
import { initialInvoice, type InvoiceInput } from "@/lib/softdreams/invoice";
import { buildAdjustmentBody, adjustmentIssues } from "@/lib/softdreams/adjustment-invoice";
import { buildHtmlInvoiceBatch, htmlFormIssues } from "@/lib/softdreams/html-invoice";
import { buildCancelInvoiceBody, cancelInvoiceIssues } from "@/lib/softdreams/cancel-invoice";

export const runtime = "nodejs";
const MAX_BYTES = 2 * 1024 * 1024;

async function readLimited(stream: ReadableStream<Uint8Array> | null) {
  if (!stream) return "";
  const reader = stream.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > MAX_BYTES) { await reader.cancel(); throw new Error("Dữ liệu vượt quá giới hạn 2 MB."); }
      chunks.push(value);
    }
  } finally { reader.releaseLock(); }
  return Buffer.concat(chunks).toString("utf8");
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === "object" && !Array.isArray(value);
}

function string(value: unknown, field: string, max = 2000) {
  if (typeof value !== "string" || value.length > max || /[\u0000-\u0008\u000B\u000C\u000E-\u001F]/.test(value)) throw new Error(field + " không hợp lệ.");
  return value;
}

function mode(value: unknown): VatMode {
  if (value !== "single" && value !== "multi") throw new Error("Mẫu thuế không hợp lệ.");
  return value;
}

function invoiceShape(value: unknown): InvoiceInput {
  if (!isRecord(value)) throw new Error("Hóa đơn không hợp lệ.");
  for (const [key, fallback] of Object.entries(initialInvoice)) {
    if (Array.isArray(fallback)) continue;
    if (typeof value[key] !== typeof fallback || typeof value[key] === "number" && !Number.isFinite(value[key])) throw new Error("Trường hóa đơn không hợp lệ: " + key);
    if (typeof value[key] === "string") string(value[key], key, 20000);
  }
  if (!Array.isArray(value.products) || value.products.length > 9999 || !Array.isArray(value.fees) || value.fees.length > 1000) throw new Error("Danh sách dòng hàng hoặc lệ phí không hợp lệ.");
  for (const [index, row] of value.products.entries()) {
    if (!isRecord(row)) throw new Error("Dòng hàng " + (index + 1) + " không hợp lệ.");
    for (const [key, fallback] of Object.entries(initialInvoice.products[0])) {
      if (typeof row[key] !== typeof fallback || typeof row[key] === "number" && !Number.isFinite(row[key])) throw new Error("Trường dòng hàng không hợp lệ: " + key);
      if (typeof row[key] === "string") string(row[key], key, 20000);
    }
  }
  for (const [index, row] of value.fees.entries()) {
    if (!isRecord(row)) throw new Error("Lệ phí " + (index + 1) + " không hợp lệ.");
    for (const [key, fallback] of Object.entries({ name: "", amount: "", feeRate: "", vatRate: "", vatRateOther: "", vatAmount: "", totalCharge: "" })) {
      if (typeof row[key] !== typeof fallback) throw new Error("Trường lệ phí không hợp lệ: " + key);
      string(row[key], key, 20000);
    }
  }
  return value as InvoiceInput;
}

function replacementOptions(value: unknown): ReplacementOptions {
  if (!isRecord(value) || !isRecord(value.related)) throw new Error("Tham số thay thế không hợp lệ.");
  for (const [key, fallback] of Object.entries(initialReplacement)) {
    if (key === "related") continue;
    if (typeof value[key] !== typeof fallback) throw new Error("Tham số thay thế không hợp lệ: " + key);
    if (typeof value[key] === "string") string(value[key], key, 20000);
  }
  for (const key of Object.keys(initialReplacement.related) as Array<keyof ReplacementOptions["related"]>) string(value.related[key], "RelatedInvoice." + key);
  return value as ReplacementOptions;
}

function prepareIssue(input: Record<string, unknown>): Record<string, unknown> {
  if (!Array.isArray(input.invoices) || input.invoices.length < 1 || input.invoices.length > 50) throw new Error("Mỗi gói cần từ 1 đến 50 hóa đơn.");
  if (!Array.isArray(input.modes) || input.modes.length !== input.invoices.length) throw new Error("Số mẫu thuế không khớp số hóa đơn.");
  if (typeof input.updateCus !== "boolean" || typeof input.convert !== "boolean") throw new Error("Cờ request không hợp lệ.");
  const ikeyEmail = string(input.ikeyEmail, "IkeyEmail");
  const modes = input.modes.map(mode);
  const issueNumbers = input.invoices.map((row, index) => string(isRecord(row) ? row.issueInvNo : undefined, "Hóa đơn " + (index + 1) + ": InvNo", 20));
  const clean = validateInvoiceBatch(input.invoices);
  if (clean.some(row => row.profile !== "tt78" || row.convert !== 0)) throw new Error("Form phát hành cần mẫu TT78 và dữ liệu Unicode.");
  const invoices: IssueInvoice[] = clean.map((row, index) => ({ ...row, issueInvNo: issueNumbers[index] }));
  invoices.forEach((row, index) => {
    const issues = issueInvoiceIssues(row, modes[index]);
    if (issues.length) throw new Error(`Hóa đơn ${index + 1}: ${issues[0].message}`);
  });
  return issueBody(invoices, modes, input.updateCus, ikeyEmail, input.convert);
}

function prepareInvoice(input: Record<string, unknown>): Record<string, unknown> {
  const invoice = invoiceShape(input.invoice);
  const vatMode = mode(input.mode);
  if (invoice.profile !== "tt78" || invoice.convert !== 0) throw new Error("Form importInvoice cần mẫu TT78 và dữ liệu Unicode.");
  const issues = htmlFormIssues(invoice, vatMode);
  if (issues.length) throw new Error(issues[0].message);
  const xml = buildHtmlInvoiceBatch([invoice], [vatMode]);
  return { XmlData: xml, ...(invoice.pattern ? { Pattern: invoice.pattern } : {}), ...(invoice.serial.trim() ? { Serial: invoice.serial } : {}) };
}

function prepareReplacement(input: Record<string, unknown>): Record<string, unknown> {
  const invoice = invoiceShape(input.invoice);
  const vatMode = mode(input.mode);
  const options = replacementOptions(input.options);
  if (invoice.profile !== "tt78" || invoice.convert !== 0) throw new Error("Form thay thế cần mẫu TT78 và dữ liệu Unicode.");
  const issues = replacementIssues(invoice, vatMode, options);
  if (issues.length) throw new Error(issues[0].message);
  return buildReplacementBody(invoice, vatMode, options);
}

function prepareAdjustment(input: Record<string, unknown>): Record<string, unknown> {
  const invoice = invoiceShape(input.invoice);
  const vatMode = mode(input.mode);
  const options = replacementOptions(input.options);
  if (invoice.profile !== "tt78" || invoice.convert !== 0) throw new Error("Form điều chỉnh cần mẫu TT78 và dữ liệu Unicode.");
  const issues = adjustmentIssues(invoice, vatMode, options);
  if (issues.length) throw new Error(issues[0].message);
  return buildAdjustmentBody(invoice, vatMode, options);
}

function prepareCancel(input: Record<string, unknown>): Record<string, unknown> {
  const value = {
    ikey: string(input.ikey ?? "", "Ikey", 200),
    pattern: string(input.pattern ?? "", "Pattern", 100),
  };
  const issues = cancelInvoiceIssues(value);
  if (issues.length) throw new Error(issues[0].message);
  return buildCancelInvoiceBody(value);
}

const actionPreparers = {
  "invoice": prepareInvoice,
  "import-and-issue": prepareIssue,
  "replace-invoice": prepareReplacement,
  "adjust-invoice": prepareAdjustment,
  "cancel-invoice": prepareCancel,
} satisfies Partial<Record<keyof typeof SOFTDREAMS_APIS, (input: Record<string, unknown>) => Record<string, unknown>>>;
type Action = keyof typeof actionPreparers;

function prepare(input: unknown): { action: Action; body: Record<string, unknown> } {
  if (!isRecord(input)) throw new Error("Request không hợp lệ.");
  const action = input.action;
  if (typeof action !== "string" || !Object.hasOwn(actionPreparers, action)) throw new Error("API không được hỗ trợ.");
  return { action: action as Action, body: actionPreparers[action as Action](input) };
}

export async function POST(request: Request) {
  if (!isSameRequestOrigin(request)) return Response.json({ message: "Origin không được phép." }, { status: 403 });
  let action: Action;
  let payload: Record<string, unknown>;
  try {
    ({ action, body: payload } = prepare(JSON.parse(await readLimited(request.body))));
    if (Buffer.byteLength(JSON.stringify(payload)) > MAX_BYTES) throw new Error("Gói XML vượt giới hạn 2 MB.");
  } catch (error) {
    return Response.json({ message: error instanceof Error ? error.message : "Request không hợp lệ." }, { status: 400, headers: { "Cache-Control": "no-store" } });
  }
  const started = performance.now();
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 30000);
  try {
    const headers = new Headers({ "Content-Type": "application/json", Accept: "application/json" });
    headers.set("Authentication", createAuthen(SOFTDREAMS_APIS[action].method));
    const response = await fetch(softdreamsEndpoint(action), { method: "POST", headers, body: JSON.stringify(payload), cache: "no-store", redirect: "error", signal: controller.signal });
    const body = await readLimited(response.body);
    let businessOk = false;
    try {
      const parsed = JSON.parse(body);
      businessOk = Number(parsed.Status) === 2 && ((action === "cancel-invoice" && parsed.ErrorCode == null) || Number(parsed.ErrorCode) === 0);
    }
    catch { /* Preserve non-JSON upstream errors. */ }
    const safeHeaders: Record<string, string> = {};
    for (const name of ["content-type", "date", "retry-after"]) {
      const value = response.headers.get(name);
      if (value) safeHeaders[name] = value;
    }
    return Response.json({ status: response.status, statusText: response.statusText, duration: Math.round(performance.now() - started), size: Buffer.byteLength(body), headers: safeHeaders, body, ok: response.ok && businessOk }, { headers: { "Cache-Control": "no-store" } });
  } catch {
    const timedOut = controller.signal.aborted;
    return Response.json({ message: timedOut ? "Softdreams quá thời gian (30 giây). Kiểm tra Ikey trước khi gửi lại." : "Không đọc được phản hồi Softdreams. Kiểm tra Ikey trước khi gửi lại." }, { status: timedOut ? 504 : 502, headers: { "Cache-Control": "no-store" } });
  } finally { clearTimeout(timeout); }
}
