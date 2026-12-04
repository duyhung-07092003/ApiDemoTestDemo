export type XmlScope = "invoice" | "product" | "fee";
export type XmlSelection = { tag: string; scope: XmlScope; index?: number; invoiceIndex: number };

const FIELD_TO_XML_TAG: Record<string, string> = {
  buyer: "Buyer", customer: "CusName", tax: "CusTaxCode", address: "CusAddress",
  phone: "CusPhone", email: "Email", payment: "PaymentMethod", vatRate: "VATRate",
  vatRateOther: "VATRateOther", amountInWords: "AmountInWords", currency: "CurrencyUnit",
  date: "ArisingDate", identification: "CusIdentification", provinceCode: "ProvinceCode",
  provinceName: "ProvinceName", communeCode: "CommuneCode", communeName: "CommuneName",
  passportNo: "PassportNo", storeCode: "StoreCode", storeName: "StoreName",
  bankName: "CusBankName", bankNo: "CusBankNo", customerCode: "CusCode",
  customerEmails: "CusEmails", emailCC: "EmailCC", exchangeRate: "ExchangeRate",
  listAttachNum: "ListAttachNum", listAttachDate: "ListAttachDate",
  locationCode: "LocationCode", locationName: "LocationName", locationAddress: "LocationAddress",
  fkey: "Fkey", taxAuthorityCode: "TaxAuthorityCode",
  budgetaryRelationshipCode: "BudgetaryRelationshipCode",
  ikey: "Ikey", totalOverride: "Total", vatAmountOverride: "VATAmount", amountOverride: "Amount",
  discount: "Discount", discountAmount: "DiscountAmount", extra: "Extra", note: "Note",
  comAddress: "ComAddress", profileCode: "ProfileCode", taxFreeDeductions: "TaxFreeDeductions",
  payOrderOrgTaxCode: "PayOrderOrgTaxCode", payOrderOrgName: "PayOrderOrgName", payOrderOrgAddress: "PayOrderOrgAddress",
  issueInvNo: "InvNo", invNo: "InvNo", reasonCode: "AdjustReplaceReasonCode", type: "Type",
};

const PRODUCT_FIELD_TO_XML_TAG: Record<string, string> = {
  name: "ProdName", unit: "ProdUnit", price: "ProdPrice", quantity: "ProdQuantity",
  code: "Code", feature: "Feature", vat: "VATRate", vatRate: "VATRate",
  vatRateOther: "VATRateOther", extra: "Extra",
  discount: "Discount", discountAmount: "DiscountAmount", totalOverride: "Total",
  vatAmountOverride: "VATAmount", amountOverride: "Amount",
};

const FEE_FIELD_TO_XML_TAG: Record<string, string> = {
  name: "Name", amount: "Amount", feeRate: "FeeRate", vatRate: "VATRate",
  vatRateOther: "VATRateOther", vatAmount: "VATAmount", totalCharge: "TotalCharge",
};

export function issueFieldToXmlSelection(field: string, invoiceIndex: number): XmlSelection | null {
  const direct = FIELD_TO_XML_TAG[field];
  if (direct) return { tag: direct, scope: "invoice", invoiceIndex };
  const m = field.match(/^products\[(\d+)\]\.([^.]+)/);
  if (m) {
    const tag = PRODUCT_FIELD_TO_XML_TAG[m[2]];
    if (tag) return { tag, scope: "product", index: Number(m[1]), invoiceIndex };
  }
  const fee = field.match(/^fees\[(\d+)\]\.([^.]+)/);
  if (fee) {
    const tag = FEE_FIELD_TO_XML_TAG[fee[2]];
    if (tag) return { tag, scope: "fee", index: Number(fee[1]), invoiceIndex };
  }
  return null;
}
