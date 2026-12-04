import { buildHtmlInvoiceBatch, htmlInvoiceIssues, htmlFormWarnings, toHtmlVatInvoice, type InvoiceVatMode } from "./html-invoice";
import type { InvoiceIssue } from "./validate";
import type { InvoiceInput } from "./invoice";
import { vat8SnapshotWarning } from "./vat8-snapshot";
import { ADJUST_REPLACE_REASON_CODES } from "./adjust-replace-reasons";

export const RELATED_INVOICE_TYPES = [
  "Hóa đơn điện tử", "Hóa đơn có mã xác thực QĐ 1209/2660", "Hóa đơn NĐ 51/04", "Hóa đơn đặt in NĐ 123",
  "Chứng từ khấu trừ TNCN", "Chứng từ TNCN kinh doanh trên nền tảng số", "Biên lai không in sẵn mệnh giá",
  "Biên lai in sẵn mệnh giá", "Biên lai cơ quan thuế", "Biên lai TT 303/NĐ 51", "Chứng từ TNCN NĐ 123",
].map((label, index) => ({ value: String(index + 1), label: `${index + 1} · ${label}` }));
export type ReplacementOptions = {
  originalIkey: string; external: boolean; originalDate: string;
  related: { pattern: string; serial: string; no: string; date: string; type: string };
  reasonCode: string; note: string; invNo: string;
  attachment: string; createDocument: boolean; deleteIkey: boolean;
};
export const initialReplacement: ReplacementOptions = {
  originalIkey: "", external: false, originalDate: "",
  related: { pattern: "", serial: "", no: "", date: "", type: "3" },
  reasonCode: "13", note: "", invNo: "", attachment: "", createDocument: false, deleteIkey: false,
};
const escape = (text: string) => text.replace(/[&<>]/g, char => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" })[char]!);
const xmlDate = (date: string) => date.split("-").reverse().join("/");
const validDate = (date: string) => /^\d{4}-\d{2}-\d{2}$/.test(date) && Number.isFinite(Date.parse(date)) && new Date(date).toISOString().slice(0, 10) === date;

export function buildReplacementXml(value: InvoiceInput, mode: InvoiceVatMode, options: ReplacementOptions) {
  return buildCorrectiveXml(value, mode, options, "ReplaceInv");
}

export function buildCorrectiveXml(value: InvoiceInput, mode: InvoiceVatMode, options: ReplacementOptions, root: "ReplaceInv" | "AdjustInv", type?: 2 | 3 | 4) {
  // Reuse the invoice/product serializer, with the replacement XSD's single root.
  const invoice = buildHtmlInvoiceBatch([{ ...value, storeCode: "", storeName: "" }], [mode]).split("    <Invoice>\n")[1].split("\n    </Invoice>")[0];
  const tag = (name: string, value: string) => value.trim() ? `  <${name}>${escape(value.trim())}</${name}>` : "";
  const extraFields = { Fkey: value.fkey, CusCode: value.customerCode, CusBankName: value.bankName, CusBankNo: value.bankNo, Email: value.email, EmailCC: value.emailCC, CusEmails: value.customerEmails, PassportNo: value.passportNo, BudgetaryRelationshipCode: value.budgetaryRelationshipCode, ComAddress: value.comAddress, Note: value.note, ProfileCode: value.profileCode, PayOrderOrgTaxCode: value.payOrderOrgTaxCode, PayOrderOrgName: value.payOrderOrgName, PayOrderOrgAddress: value.payOrderOrgAddress, Discount: value.discount, DiscountAmount: String(value.discountAmount), TaxFreeDeductions: value.taxFreeDeductions };
  return [`<${root}>`, ...invoice.split("\n").map(line => line.slice(4)), ...Object.entries(extraFields).map(([name, content]) => tag(name, content)), ...(type ? [`  <Type>${type}</Type>`] : []), tag("AdjustReplaceReasonCode", options.reasonCode), tag("ProcessInvNote", options.note), tag("InvNo", options.invNo), `</${root}>`].filter(Boolean).join("\n");
}

export function buildReplacementBody(value: InvoiceInput, mode: InvoiceVatMode, options: ReplacementOptions) {
  return {
    ...(!options.external ? { Ikey: options.originalIkey.trim() } : { RelatedInvoice: {
      Pattern: options.related.pattern.trim(), Serial: options.related.serial.trim(), No: Number(options.related.no),
      ArisingDate: xmlDate(options.related.date), RelatedType: Number(options.related.type),
    } }),
    ...(value.pattern.trim() ? { Pattern: value.pattern.trim().toUpperCase() } : {}),
    ...(value.serial.trim() ? { Serial: value.serial.trim() } : {}),
    XmlData: buildReplacementXml(value, mode, options),
    ...(options.createDocument ? { CreateDocument: true, ...(options.deleteIkey ? { DeleteIkey: true } : {}) } : {}),
    ...(options.attachment.trim() ? { Attachment: options.attachment } : {}),
  };
}

export function replacementParameterIssues(options: ReplacementOptions, newIkey = ""): InvoiceIssue[] {
  const issues: InvoiceIssue[] = [];
  const add = (field: string, message: string) => issues.push({ field, message });
  if (!options.external && !options.originalIkey.trim()) add("originalIkey", "Ikey hoặc thông tin liên quan của hóa đơn gốc không được đồng thời bỏ trống.");
  if (options.external) {
    const r = options.related;
    if (!r.pattern.trim() || r.pattern.length > 11) add("related.pattern", "Mẫu số hóa đơn gốc bắt buộc, tối đa 11 ký tự.");
    if (r.serial.length > 8) add("related.serial", "Ký hiệu hóa đơn gốc tối đa 8 ký tự.");
    if (/^[1-6][CK]\d{2}[TDLMNBGH][A-Z]{2}$/i.test(r.pattern.trim()) && r.serial.trim()) add("related.serial", "Pattern TT78 gộp ký hiệu: Serial hóa đơn gốc phải để trống.");
    if (!/^[+-]?\d+$/.test(r.no) || !Number.isSafeInteger(Number(r.no)) || Number(r.no) === 0 || Number(r.no) < -2147483648 || Number(r.no) > 2147483647) add("related.no", "Số hóa đơn gốc phải là số nguyên khác 0 trong miền Int32.");
    if (!validDate(r.date)) add("related.date", "Ngày hóa đơn gốc không hợp lệ.");
    if (!/^\d+$/.test(r.type) || Number(r.type) < 1 || Number(r.type) > 11) add("related.type", "RelatedType phải thuộc danh mục 1–11.");
  }
  if (options.originalDate && !validDate(options.originalDate)) add("originalDate", "Ngày gốc dùng đối chiếu thuế 8% không hợp lệ.");
  if (options.invNo && (!/^\+?\d+$/.test(options.invNo) || Number(options.invNo) <= 0 || !Number.isSafeInteger(Number(options.invNo)))) add("invNo", "InvNo phải là số nguyên dương.");
  if (options.reasonCode && options.reasonCode !== "0" && !ADJUST_REPLACE_REASON_CODES.has(options.reasonCode)) add("reasonCode", "Mã lý do không hợp lệ hoặc không tồn tại trong danh mục quy định của Cơ quan Thuế.");
  if (!options.external && options.originalIkey.trim() && newIkey.trim() === options.originalIkey.trim()) add("ikey", "Ikey hóa đơn mới phải khác Ikey hóa đơn gốc.");
  return issues;
}

export function replacementDateIssues(date: string, options: ReplacementOptions): InvoiceIssue[] {
  const issues: InvoiceIssue[] = [];
  if (options.invNo && /^\+?\d+$/.test(options.invNo) && Number(options.invNo) > 0) {
    const originalDate = options.external ? options.related.date : options.originalDate;
    if (originalDate && validDate(originalDate) && date && date < originalDate) issues.push({ field: "date", message: "Hóa đơn thay thế có InvNo không được lập trước ngày hóa đơn gốc." });
    if (options.external && Number(options.related.no) > Number(options.invNo)) issues.push({ field: "invNo", message: "Số hóa đơn gốc lớn hơn số hóa đơn thay thế trong dải chờ ký." });
  }
  return issues;
}

export function replacementIssues(value: InvoiceInput, mode: InvoiceVatMode, options: ReplacementOptions): InvoiceIssue[] {
  const issues = [...replacementParameterIssues(options, value.ikey), ...replacementDateIssues(value.date, options)];
  // Replacement uses its own business flow. Do not apply importInvoice's discount/list checks.
  issues.push(...htmlInvoiceIssues(value, mode).filter(issue => !(issue.field === "products" && issue.message.startsWith("Chiết khấu vượt"))));
  return issues;
}

export function replacementWarnings(value: InvoiceInput, mode: InvoiceVatMode, options: ReplacementOptions) {
  const warnings = htmlFormWarnings(value, mode).filter(issue => !issue.message.includes("CheckVAT8"));
  if (options.invNo) warnings.push({ field: "invNo", message: "Chỉ dùng khi công ty bật InsertToStrip, nếu không API trả 412." });
  if (!options.reasonCode || Number(options.reasonCode) === 0) warnings.push({ field: "reasonCode", message: "Không gửi mã lý do hoặc mã 0: việc nhận request phụ thuộc cấu hình mặc định và giai đoạn chuyển đổi trên server." });
  const date = options.external ? options.related.date : options.originalDate;
  const rates = [mode === "single" || value.sendDefaultVatRate ? value.vatRate : 0, ...toHtmlVatInvoice(value, mode).products.map(row => row.vat), ...value.fees.flatMap(fee => [Number(fee.vatRate), Number(fee.feeRate)])];
  if (rates.includes(8) && !date) warnings.push({ field: "originalDate", message: "Chưa có ngày hóa đơn gốc để đối chiếu thuế 8%; ngày này không gửi trong body khi dùng Ikey gốc." });
  const vat8 = vat8SnapshotWarning(value.pattern, date, rates);
  if (date && vat8) warnings.push({ field: "originalDate", message: "Ngày hóa đơn gốc: " + vat8 });
  return warnings;
}

export function replacementSample(value: InvoiceInput, options: ReplacementOptions) {
  return { Status: 2, Message: "Ok", ErrorCode: 0, Data: {
    Pattern: value.pattern, Serial: value.serial, KeyInvoiceNo: { [value.ikey || "AUTO_REP_0001"]: "<số được cấp>" },
    Invoices: [{ Ikey: value.ikey || "AUTO_REP_0001", No: "<số được cấp>", Status: "<đã ký>", LinkView: "<link tra cứu từ server>" }],
    ...(options.createDocument ? { KeyDocumentStatus: { [value.ikey || "AUTO_REP_0001"]: "<trạng thái biên bản do server trả>" } } : {}),
  } };
}
