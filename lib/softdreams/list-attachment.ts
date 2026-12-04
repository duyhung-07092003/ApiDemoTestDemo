import { calculateInvoice, calculateProduct, type InvoiceInput } from "./invoice";

// A negative goods line needs its supporting list, even if other goods offset it.
export function requiresListAttachment(value: InvoiceInput) {
  const hasGoods = value.products.some(product => product.feature === "1" || product.feature === "5");
  const totals = calculateInvoice(value);
  if (hasGoods && (totals.amount < 0 || totals.total + totals.vat < 0)) return true;
  return value.products.some(product => {
    const amount = calculateProduct(product, value.currency).amount;
    const feature = product.feature || (amount < 0 ? "3" : amount === 0 ? "4" : "1");
    return (feature === "1" || feature === "5") && amount < 0;
  });
}
