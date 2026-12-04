import { calculateInvoice, type InvoiceInput } from "./invoice";
import type { InvoiceVatMode } from "./html-invoice";
import { buildCorrectiveXml, replacementIssues, replacementWarnings, replacementSample, type ReplacementOptions } from "./replacement-invoice";

export type AdjustmentOptions = ReplacementOptions;

export function adjustmentType(value: InvoiceInput): 2 | 3 | 4 {
  const amount = calculateInvoice(value).amount;
  return amount > 0 ? 2 : amount < 0 ? 3 : 4;
}

export function buildAdjustmentBody(value: InvoiceInput, mode: InvoiceVatMode, options: AdjustmentOptions) {
  const oldInvoice = options.external ? { RelatedInvoice: {
    Pattern: options.related.pattern.trim(), Serial: options.related.serial.trim(), No: Number(options.related.no),
    ArisingDate: options.related.date.split("-").reverse().join("/"), RelatedType: Number(options.related.type),
  } } : { Ikey: options.originalIkey.trim() };
  return {
    ...oldInvoice,
    ...(value.pattern.trim() ? { Pattern: value.pattern.trim().toUpperCase() } : {}),
    ...(value.serial.trim() ? { Serial: value.serial.trim() } : {}),
    XmlData: buildCorrectiveXml(value, mode, options, "AdjustInv", adjustmentType(value)),
    ...(options.createDocument ? { CreateDocument: true } : {}),
    ...(options.attachment.trim() ? { Attachment: options.attachment } : {}),
  };
}

export function adjustmentIssues(value: InvoiceInput, mode: InvoiceVatMode, options: AdjustmentOptions) {
  const issues = replacementIssues(value, mode, options);
  if (!value.date.trim()) issues.push({ field: "date", message: "ArisingDate bắt buộc trong form điều chỉnh." });
  value.products.forEach((product, index) => {
    if (!product.feature) issues.push({ field: `products[${index}].feature`, message: `Feature của sản phẩm ${index + 1} bắt buộc trong form điều chỉnh.` });
  });
  return issues;
}

export function adjustmentWarnings(value: InvoiceInput, mode: InvoiceVatMode, options: AdjustmentOptions) {
  return replacementWarnings(value, mode, options);
}

export function adjustmentSample(value: InvoiceInput, options: AdjustmentOptions) {
  return replacementSample(value, options);
}
