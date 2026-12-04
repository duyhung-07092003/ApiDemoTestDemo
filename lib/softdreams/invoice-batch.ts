import { buildInvoiceEntry, type InvoiceInput } from "./invoice";
import { validateInvoice } from "./validate";

// Application limit; the provider's MaxBlockInv may differ by deployment.
export const MAX_INVOICES_PER_REQUEST = 50;
export const SHARED_INVOICE_FIELDS = ["pattern", "serial", "convert", "profile", "specialInvoice"] as const;

export function createInvoiceIkey(): string {
  if (globalThis.crypto?.randomUUID) return globalThis.crypto.randomUUID();
  const bytes = new Uint8Array(16);
  if (globalThis.crypto?.getRandomValues) globalThis.crypto.getRandomValues(bytes);
  else for (let index = 0; index < bytes.length; index++) bytes[index] = Math.floor(Math.random() * 256);
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = Array.from(bytes, byte => byte.toString(16).padStart(2, "0")).join("");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

export function buildInvoiceBatch(invoices: InvoiceInput[]) {
  return ["<Invoices>", ...invoices.map(buildInvoiceEntry), "</Invoices>"].join("\n");
}

export function validateInvoiceBatch(value: unknown): InvoiceInput[] {
  if (!Array.isArray(value) || !value.length || value.length > MAX_INVOICES_PER_REQUEST) {
    throw new Error(`Mỗi gói cần từ 1 đến ${MAX_INVOICES_PER_REQUEST} hóa đơn.`);
  }
  const keys = new Set<string>();
  const invoices = value.map((row, index) => {
    let invoice: InvoiceInput;
    try { invoice = validateInvoice(row); }
    catch (error) { throw new Error(`Hóa đơn ${index + 1}: ${error instanceof Error ? error.message : "Dữ liệu không hợp lệ."}`); }
    const key = invoice.ikey.trim();
    if (keys.has(key)) throw new Error(`Hóa đơn ${index + 1}: Ikey bị trùng trong gói.`);
    keys.add(key);
    return invoice;
  });
  for (const [index, invoice] of invoices.entries()) {
    if (SHARED_INVOICE_FIELDS.some((key) => invoice[key] !== invoices[0][key])) {
      throw new Error(`Hóa đơn ${index + 1}: Pattern, Serial, Convert và loại mẫu phải thống nhất trong gói.`);
    }
  }
  return invoices;
}
