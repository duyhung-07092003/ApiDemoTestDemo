import type { InvoiceInput } from "./invoice";

export function applyInvoiceRange(invoice: InvoiceInput, specialInvoice: string): InvoiceInput {
  const changed = invoice.specialInvoice !== specialInvoice;
  return { ...invoice, specialInvoice, products: invoice.products.map((product) => ({
    ...product,
    feature: specialInvoice !== "0" ? (["", "1", "5"].includes(product.feature) ? "5" : product.feature) : product.feature === "5" ? "1" : product.feature,
    extra: changed ? "" : product.extra,
  })) };
}
