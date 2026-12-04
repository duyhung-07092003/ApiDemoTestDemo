import {
  calculateInvoice,
  calculateProduct,
  type InvoiceInput,
} from "./invoice";
import {
  recalculateMultiVatProduct,
  roundInvoiceMoney,
  syncMultiVatInvoice,
} from "./multi-vat";
import { amountInWordsVnd } from "./amount-in-words";

export type VatFormMode = "single" | "multi";
type Product = InvoiceInput["products"][number];

export function effectiveVatProduct(
  value: InvoiceInput,
  product: Product,
  mode: VatFormMode,
): Product {
  const inherits =
    !product.feature && (mode === "single" || product.omitVatRate);
  const omitRate =
    product.omitVatRate || (mode === "single" && !product.feature);
  const hasDefault =
    mode === "single" ||
    value.sendDefaultVatRate ||
    value.products.every((row) => row.vat === -5 && !row.omitVatRate);
  const vat = omitRate
    ? inherits && hasDefault
      ? value.vatRate
      : 0
    : product.vat;
  const other = omitRate
    ? inherits && hasDefault
      ? value.vatRateOther
      : ""
    : product.vatRateOther;
  const totalFallback =
    !product.feature &&
    (product.omitTotal ||
      (product.totalOverride !== "" && Number(product.totalOverride) === 0));
  const resolved = {
    ...product,
    vat,
    vatRateOther: other,
    ...(totalFallback
      ? {
          totalOverride: String(
            calculateProduct(product, value.currency).amount,
          ),
        }
      : product.omitTotal
        ? { totalOverride: "0" }
        : {}),
  };
  if (
    !product.omitVatAmount &&
    (product.vatAmountOverride === "" ||
      Number(product.vatAmountOverride) !== 0)
  )
    return resolved;
  const amounts = calculateProduct(resolved, value.currency);
  // API only auto-calculates tax for inherited positive invoice VAT, with no Feature.
  const tax =
    inherits && hasDefault && value.vatRate > 0
      ? roundInvoiceMoney((amounts.total * value.vatRate) / 100, value.currency)
      : 0;
  return { ...resolved, vatAmountOverride: String(tax) };
}

export function withAutomaticWords(value: InvoiceInput): InvoiceInput {
  if (value.amountInWordsEdited || value.currency !== "VND") return value;
  try {
    return {
      ...value,
      amountInWords: amountInWordsVnd(calculateInvoice(value).amount),
    };
  } catch {
    return value;
  }
}

export function syncProductTotals(
  value: InvoiceInput,
  products = value.products,
): InvoiceInput {
  return withAutomaticWords(syncMultiVatInvoice(value, products));
}

export function syncVatForm(
  value: InvoiceInput,
  mode: VatFormMode,
  products = value.products,
): InvoiceInput {
  let next = { ...value, products };
  if (mode === "multi")
    return withAutomaticWords(syncMultiVatInvoice(next, products));
  const sum = calculateInvoice({
    ...next,
    totalOverride: "",
    vatAmountOverride: "",
    amountOverride: "",
  });
  const rate =
    next.vatRate === -3
      ? Number(next.vatRateOther || 0)
      : Math.max(0, next.vatRate);
  const tax =
    (next.vatRate === -6 || next.vatRate === -7) &&
    next.vatAmountOverride !== ""
      ? Number(next.vatAmountOverride)
      : roundInvoiceMoney((sum.total * rate) / 100, next.currency);
  next = {
    ...next,
    totalOverride: String(sum.total),
    vatAmountOverride: String(tax),
    amountOverride: String(roundInvoiceMoney(sum.total + tax, next.currency)),
  };
  return withAutomaticWords(next);
}

export function changeInvoiceVat(
  value: InvoiceInput,
  vatRate: number,
  vatRateOther = value.vatRateOther,
): InvoiceInput {
  const products = value.products.map((row) =>
    recalculateMultiVatProduct(
      { ...row, vat: vatRate, vatRateOther },
      value.currency,
      true,
    ),
  );
  return syncVatForm(
    { ...value, vatRate, vatRateOther, vatAmountOverride: "" },
    "single",
    products,
  );
}

export function switchVatForm(
  value: InvoiceInput,
  mode: VatFormMode,
): InvoiceInput {
  if (mode === "multi") {
    const products = value.products.map((row) =>
      recalculateMultiVatProduct(
        { ...row, vat: value.vatRate, vatRateOther: value.vatRateOther },
        value.currency,
      ),
    );
    return syncVatForm({ ...value, sendDefaultVatRate: false }, mode, products);
  }
  const first = value.products[0];
  const next = {
    ...value,
    vatRate: first?.vat ?? value.vatRate,
    vatRateOther: first?.vatRateOther ?? value.vatRateOther,
  };
  const products = next.products.map((row) =>
    row.feature
      ? row
      : recalculateMultiVatProduct(
          { ...row, vat: next.vatRate, vatRateOther: next.vatRateOther },
          next.currency,
        ),
  );
  return syncVatForm(next, mode, products);
}
