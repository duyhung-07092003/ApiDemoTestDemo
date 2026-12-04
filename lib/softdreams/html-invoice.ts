import { calculateInvoice, calculateProduct, type InvoiceInput } from "./invoice";
import { effectiveVatProduct } from "./vat-form";
import { isFinancialLeaseInvoice } from "./multi-vat";
import { invoiceGrossFields } from "./invoice-gross";
import { requiresListAttachment } from "./list-attachment";
import { vat8SnapshotWarning } from "./vat8-snapshot";
import { invoiceIssues, type InvoiceIssue } from "./validate";

export type InvoiceVatMode = "single" | "multi";
export function htmlInvoiceIssues(value: InvoiceInput, mode: InvoiceVatMode): InvoiceIssue[] {
  return [...invoiceIssues(toHtmlVatInvoice(value, mode)), ...htmlFormIssues(value, mode)];
}
export function htmlFormIssues(value: InvoiceInput, mode: InvoiceVatMode = "single") {
  const issues: Array<{ field: string; message: string }> = [];
  if (mode === "multi" && !value.sendDefaultVatRate) value.products.forEach((product, index) => {
    if (!product.feature && product.omitVatRate) issues.push({ field: `products[${index}].vat`, message: "Không có VATRate ở cả hóa đơn và dòng không Feature: API có thể trả 500. Khai thuế suất dòng hoặc bật VATRate mặc định." });
  });
  return issues;
}
export function htmlFormWarnings(value: InvoiceInput, mode: InvoiceVatMode) {
  const warnings: Array<{ field: string; message: string }> = [];
  const vat8 = vat8SnapshotWarning(value.pattern, value.date, [value.vatRate, ...value.products.map(product => effectiveVatProduct(value, product, mode).vat), ...value.fees.flatMap(fee => [Number(fee.vatRate), Number(fee.feeRate)])]);
  if (vat8) warnings.push({ field: "date", message: vat8 });
  const totals = calculateInvoice(value);
  if (Math.abs(totals.amount - totals.total - totals.vat) > 0.01) warnings.push({ field: "amountOverride", message: "Amount khác Total + VATAmount. API nhận theo XML; sandbox không chặn chỉ vì phép cộng lệch." });
  const sums = calculateInvoice({ ...value, totalOverride: "", vatAmountOverride: "", amountOverride: "" });
  if (Math.abs(totals.total - sums.total) > 0.01 || Math.abs(totals.vat - sums.vat) > 0.01) warnings.push({ field: "totalOverride", message: "Tổng hóa đơn đang lệch tổng các dòng. Đối chiếu chứng từ trước khi gửi; API không tự sửa tổng." });
  value.products.forEach((product, index) => {
    const amounts = calculateProduct(effectiveVatProduct(value, product, mode), value.currency);
    if (Math.abs(amounts.amount - amounts.total - amounts.vatAmount) > 0.01) warnings.push({ field: `products[${index}].amountOverride`, message: `Dòng ${index + 1}: Amount khác Total + VATAmount. API nhận số tiền bạn gửi; kiểm tra lại chứng từ.` });
    if (product.feature && product.omitVatRate) warnings.push({ field: `products[${index}].vat`, message: `Dòng ${index + 1} có Feature nhưng không gửi VATRate: API dùng 0%, không kế thừa thuế hóa đơn.` });
    if (product.omitVatAmount && (product.feature || (!product.omitVatRate && mode === "multi") || value.vatRate <= 0)) warnings.push({ field: `products[${index}].vatAmountOverride`, message: `Dòng ${index + 1} thiếu VATAmount và không đủ điều kiện tự tính: API lưu tiền thuế 0.` });
    if (mode === "single" && product.feature && !product.omitVatRate && (product.vat !== value.vatRate || product.vat === -3 && product.vatRateOther !== value.vatRateOther)) warnings.push({ field: `products[${index}].vat`, message: `Dòng ${index + 1} dùng thuế suất khác mức chung. API vẫn nhận nhưng mẫu web một thuế và báo cáo có thể hiển thị khác.` });
  });
  return warnings;
}
export function toHtmlVatInvoice(value: InvoiceInput, mode: InvoiceVatMode = "single"): InvoiceInput {
  const result = { ...value, fees: value.fees.map((fee) => ({ ...fee })) };
  const totals = calculateInvoice(value);
  result.profile = "tt78";
  result.convert = 0;
  result.specialInvoice = value.specialInvoice;
  if (value.specialInvoice === "0") {
    result.provinceCode = "";
    result.provinceName = "";
    result.communeCode = "";
    result.communeName = "";
  }
  if (mode === "multi" && !value.sendDefaultVatRate) { result.vatRate = 0; result.vatRateOther = ""; }
  if (mode === "multi" && isFinancialLeaseInvoice(value)) result.vatRate = -5;
  result.totalOverride = String(totals.total);
  result.vatAmountOverride = String(totals.vat);
  result.amountOverride = String(totals.amount);
  result.products = value.products.map((product) => {
    const resolved = effectiveVatProduct(value, product, mode);
    const amounts = calculateProduct(resolved, value.currency);
    return { ...resolved,
      totalOverride: String(amounts.total), vatAmountOverride: String(amounts.vatAmount), amountOverride: String(amounts.amount),
      extra: product.extra,
    };
  });
  return result;
}

export function toHtmlSingleVatInvoice(value: InvoiceInput): InvoiceInput {
  return toHtmlVatInvoice(value, "single");
}

export function buildHtmlInvoiceBatch(invoices: InvoiceInput[], modes: InvoiceVatMode[] = []) {
  // Quotes are valid in XML text nodes. Escaping only XML markup characters keeps
  // JSON stored in <Extra> readable while remaining safe XML.
  const escape = (value: string | number) => String(value).replace(/[&<>]/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" })[char]!);
  const compactJson = (value: string) => {
    try { return JSON.stringify(JSON.parse(value)); } catch { return value; }
  };
  const tag = (name: string, value: string | number, depth = 3) => `${"  ".repeat(depth)}<${name}>${escape(value)}</${name}>`;
  const optional = (name: string, value: string | number) => String(value).trim() ? [tag(name, value)] : [];
  return ["<Invoices>", ...invoices.map((invoice, invoiceIndex) => {
    const mode = modes[invoiceIndex] ?? "single";
    const value = toHtmlVatInvoice(invoice, mode);
    return [
    "  <Inv>", "    <Invoice>", tag("Ikey", value.ikey),
    ...optional("CusName", value.customer), ...optional("Buyer", value.buyer), ...optional("CusTaxCode", value.tax.replace(/\s/g, "")), ...optional("CusAddress", value.address),
    ...optional("CusIdentification", value.identification), ...optional("CusPhone", value.phone),
    ...optional("ProvinceCode", value.provinceCode), ...optional("ProvinceName", value.provinceName), ...optional("CommuneCode", value.communeCode), ...optional("CommuneName", value.communeName),
    tag("PaymentMethod", value.payment), ...optional("ArisingDate", value.date.split("-").reverse().join("/")), tag("CurrencyUnit", value.currency), ...optional("ExchangeRate", value.exchangeRate),
    "      <Products>", ...value.products.map((product, index) => [
      "        <Product>", tag("No", index + 1, 5), ...(product.feature ? [tag("Feature", product.feature, 5)] : []), tag("ProdName", product.name, 5),
      ...(product.code ? [tag("Code", product.code, 5)] : []), ...(product.unit ? [tag("ProdUnit", product.unit, 5)] : []),
      tag("ProdQuantity", product.quantity, 5), tag("ProdPrice", product.price, 5), tag("Discount", product.discount, 5), tag("DiscountAmount", product.discountAmount, 5),
      ...(!product.omitTotal ? [tag("Total", product.totalOverride, 5)] : []), ...(!product.omitVatRate && (mode === "multi" || product.feature) ? [tag("VATRate", product.vat, 5), ...(product.vat === -3 ? [tag("VATRateOther", product.vatRateOther, 5)] : [])] : []), ...(!product.omitVatAmount ? [tag("VATAmount", product.vatAmountOverride, 5)] : []), tag("Amount", product.amountOverride, 5),
      ...(product.extra ? [tag("Extra", compactJson(product.extra), 5)] : []), "        </Product>",
    ].join("\n")), "      </Products>",
    tag("Total", value.totalOverride), tag("VATAmount", value.vatAmountOverride), ...(mode === "single" || value.sendDefaultVatRate || isFinancialLeaseInvoice(value) ? [tag("VATRate", isFinancialLeaseInvoice(value) ? -5 : value.vatRate), ...(value.vatRate === -3 ? [tag("VATRateOther", value.vatRateOther)] : [])] : []), tag("Amount", value.amountOverride), tag("AmountInWords", value.amountInWords),
    ...invoiceGrossFields(value, mode).map(([name, amount]) => tag(name, amount)),
    ...(requiresListAttachment(value) ? [tag("ListAttachNum", value.listAttachNum), tag("ListAttachDate", value.listAttachDate ? value.listAttachDate.split("-").reverse().join("/") : "")] : []),
    ...optional("LocationCode", value.locationCode), ...optional("LocationName", value.locationName), ...optional("LocationAddress", value.locationAddress),
    ...optional("StoreCode", value.storeCode), ...optional("StoreName", value.storeName), ...optional("TaxAuthorityCode", value.taxAuthorityCode),
    ...(value.extra ? [tag("Extra", compactJson(value.extra))] : []),
    ...(value.fees.length ? ["      <InvoiceFees>", ...value.fees.map((fee) => ["        <InvoiceFee>", ...Object.entries({ Name: fee.name, Amount: fee.amount, FeeRate: fee.feeRate, VATRate: fee.vatRate, VATRateOther: fee.vatRateOther, VATAmount: fee.vatAmount, TotalCharge: fee.totalCharge }).filter(([, field]) => field !== "").map(([key, field]) => tag(key, field, 5)), "        </InvoiceFee>"].join("\n")), "      </InvoiceFees>"] : []),
    "    </Invoice>", "  </Inv>",
  ].join("\n"); }), "</Invoices>"].join("\n");
}
