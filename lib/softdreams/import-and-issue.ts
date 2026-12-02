import { buildHtmlInvoiceBatch, htmlFormIssues, htmlFormWarnings, toHtmlVatInvoice } from "./html-invoice";
import { invoiceIssues } from "./validate";
import type { InvoiceInput } from "./invoice";

export const IMPORT_AND_ISSUE_PATH = "/api/publish/importAndIssueInvoice";
export type IssueInvoice = InvoiceInput & { issueInvNo: string };
export type VatMode = "single" | "multi";

export function issueXml(invoices: IssueInvoice[], modes: VatMode[]) {
  const xml = buildHtmlInvoiceBatch(invoices, modes);
  let index = 0;
  return xml.replace(/\s*<\/Invoice>/g, (closing) => {
    const number = invoices[index++]?.issueInvNo.trim();
    return number ? `\n      <InvNo>${number.replace(/[&<>]/g, char => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" })[char]!)}</InvNo>\n    </Invoice>` : closing;
  });
}

export function issueBody(invoices: IssueInvoice[], modes: VatMode[], updateCus: boolean, ikeyEmail = "", convert = false) {
  const first = invoices[0];
  return {
    XmlData: issueXml(invoices, modes),
    ...(first?.pattern.trim() ? { Pattern: first.pattern.trim().toUpperCase() } : {}),
    ...(first?.serial.trim() ? { Serial: first.serial.trim() } : {}),
    ...(ikeyEmail.trim() ? { IkeyEmail: ikeyEmail.trim() } : {}),
    ...(convert ? { Convert: 1 } : {}),
    ...(!updateCus ? { updateCus: false } : {}),
  };
}

export function issueInvoiceIssues(invoice: IssueInvoice, mode: VatMode) {
  const issues = [...invoiceIssues(toHtmlVatInvoice(invoice, mode)), ...htmlFormIssues(invoice, mode)];
  const no = invoice.issueInvNo.trim();
  if (no && (!/^\+?\d+$/.test(no) || Number(no) <= 0 || !Number.isSafeInteger(Number(no)))) issues.unshift({ field: "issueInvNo", message: "InvNo phải là số nguyên dương" });
  return issues;
}

export function issueWarnings(invoices: IssueInvoice[], modes: VatMode[]) {
  const warnings = invoices.flatMap((invoice, index) => [
    ...htmlFormWarnings(invoice, modes[index] ?? "single"),
    ...(invoice.issueInvNo.trim() ? [{ field: "issueInvNo", message: `Hóa đơn ${index + 1}: Chỉ dùng khi công ty bật InsertToStrip, nếu không API trả 412.` }] : []),
  ]);
  if (invoices.length > 50) warnings.push({ field: "invoices", message: "Khuyến nghị tối đa 50 hóa đơn mỗi request." });
  return warnings;
}
