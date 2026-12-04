import { calculateProduct, calculateInvoice, VAT_RATES, type InvoiceInput } from "./invoice";

export type InvoiceProduct = InvoiceInput["products"][number];

export function roundInvoiceMoney(value: number, currency: string) {
  const digits = currency === "VND" ? 0 : 2;
  const factor = 10 ** digits;
  return Math.round((value + Number.EPSILON) * factor) / factor;
}

export function multiVatRate(product: InvoiceProduct) {
  return product.vat === -3 ? Number(product.vatRateOther || 0) : Math.max(0, product.vat);
}

export function recalculateMultiVatProduct(product: InvoiceProduct, currency: string, resetSpecialNegative = false): InvoiceProduct {
  const total = calculateProduct({ ...product, vatAmountOverride: "", amountOverride: "" }, currency).total;
  const preserveEnteredTax = !resetSpecialNegative && (product.vat === -6 || product.vat === -7) && product.vatAmountOverride !== "";
  const vatAmount = preserveEnteredTax ? Number(product.vatAmountOverride) : roundInvoiceMoney(total * multiVatRate(product) / 100, currency);
  return { ...product, totalOverride: String(total), vatAmountOverride: String(vatAmount), amountOverride: String(roundInvoiceMoney(total + vatAmount, currency)) };
}

export function multiVatLineTotals(value: InvoiceInput) {
  return value.products.reduce((sum, product) => {
    const amounts = calculateProduct(product, value.currency);
    const feature = product.feature || (amounts.amount < 0 ? "3" : amounts.amount === 0 ? "4" : "1");
    if (feature === "2" || feature === "4") return sum;
    const signed = (amount: number) => feature === "3" ? -Math.abs(amount) : amount;
    return {
      total: sum.total + signed(amounts.total),
      vat: sum.vat + signed(amounts.vatAmount),
      amount: sum.amount + signed(amounts.amount),
    };
  }, { total: 0, vat: 0, amount: 0 });
}

export function syncMultiVatInvoice(value: InvoiceInput, products = value.products): InvoiceInput {
  const next = { ...value, products };
  const sums = multiVatLineTotals(next);
  return { ...next, totalOverride: String(sums.total), vatAmountOverride: String(sums.vat), amountOverride: String(sums.amount) };
}

const GROSS_LABELS = new Map<number, string>(VAT_RATES.map(([rate, label]) => [rate, label]));

export function multiVatGrossGroups(value: InvoiceInput, mode: "single" | "multi" = "multi") {
  const invoiceTotals = calculateInvoice(value);
  return VAT_RATES.map(([rate]) => {
    if (mode === "single") {
      const active = value.vatRate === rate;
      return { rate, label: GROSS_LABELS.get(rate) ?? String(rate), active,
        count: active ? value.products.length : 0,
        otherRates: active && rate === -3 && value.vatRateOther ? [value.vatRateOther] : [],
        total: active ? invoiceTotals.total : 0,
        vat: active && rate !== 0 ? invoiceTotals.vat : 0,
        amount: active ? invoiceTotals.amount : 0 };
    }
    const products = value.products.filter((product) => {
      const amount = calculateProduct(product, value.currency).amount;
      const feature = product.feature || (amount < 0 ? "3" : amount === 0 ? "4" : "1");
      return product.vat === rate && feature !== "2" && feature !== "4";
    });
    const sums = products.reduce((sum, product) => {
      const amounts = calculateProduct(product, value.currency);
      const signed = (amount: number) => product.feature === "3" || (!product.feature && amounts.amount < 0) ? -Math.abs(amount) : amount;
      return { total: sum.total + signed(amounts.total), vat: sum.vat + signed(amounts.vatAmount), amount: sum.amount + signed(amounts.amount) };
    }, { total: 0, vat: 0, amount: 0 });
    const otherRates = rate === -3 ? [...new Set(products.map((product) => product.vatRateOther).filter(Boolean))] : [];
    // Explicit XML bundles retain decimal(21,6) precision, rather than applying
    // the server's currency rounding for groups it computes itself.
    const decimal = (amount: number) => Number(amount.toFixed(6));
    return { rate, label: GROSS_LABELS.get(rate) ?? String(rate), active: value.products.some(product => product.vat === rate), count: products.length, otherRates,
      total: decimal(sums.total), vat: decimal(sums.vat), amount: decimal(sums.amount) };
  });
}

export function isFinancialLeaseInvoice(value: InvoiceInput) {
  return value.products.length > 0 && value.products.every((product) => product.vat === -5);
}
