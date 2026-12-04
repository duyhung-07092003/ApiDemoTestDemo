import type { InvoiceInput } from "./invoice";
import { multiVatGrossGroups } from "./multi-vat";

// These are XML names, which differ from the C#/DB names for -6 and -7.
export const GROSS_XML_TAGS: Record<number, readonly [string, string, string]> = {
  10: ["GrossValue10", "VatAmount10", "Amount10"],
  8: ["GrossValue8", "VatAmount8", "Amount8"],
  5: ["GrossValue5", "VatAmount5", "Amount5"],
  0: ["GrossValue0", "VatAmount0", "Amount0"],
  [-1]: ["GrossValue", "VatAmountNoVAT", "AmountNoVAT"],
  [-2]: ["GrossValueNDeclared", "VatAmountNDeclared", "AmountNDeclared"],
  [-3]: ["GrossValueContractor", "VatAmountContractor", "AmountOther"],
  [-5]: ["GrossCTTC", "VatAmountCTTC", "AmountCTTC"],
  [-6]: ["GrossKTPVDC", "VatAmountKTPVDC", "AmountKTPVDC"],
  [-7]: ["GrossKTGTT", "VatAmountKTGTT", "AmountKTGTT"],
};

export function grossSourceTag(tag: string): "Total" | "VATAmount" | "Amount" | undefined {
  for (const tags of Object.values(GROSS_XML_TAGS)) {
    const index = tags.findIndex(name => name === tag);
    if (index >= 0) return (["Total", "VATAmount", "Amount"] as const)[index];
  }
  return undefined;
}

// The server accepts each of these bundles independently, only when every tag
// is present. Sending just the three tags for 10%, for example, is insufficient.
export const GROSS_XML_BUNDLES = [
  { rates: [-1, 0, 5, 10, -2, -3], tags: ["GrossValue", "GrossValue0", "GrossValue5", "GrossValue10", "GrossValueNDeclared", "GrossValueContractor", "VatAmount0", "VatAmount5", "VatAmount10", "VatAmountNDeclared", "VatAmountContractor"] },
  { rates: [0, 5, 10, -2, -3], tags: ["Amount0", "Amount5", "Amount10", "AmountNDeclared", "AmountOther"] },
  { rates: [-1], tags: ["VatAmountNoVAT", "AmountNoVAT"] },
  ...[8, -5, -6, -7].map(rate => ({ rates: [rate], tags: GROSS_XML_TAGS[rate] })),
] as const;

export function invoiceGrossFields(value: InvoiceInput, mode: "single" | "multi") {
  const groups = multiVatGrossGroups(value, mode);
  const values = new Map(groups.flatMap(group => {
    const tags = GROSS_XML_TAGS[group.rate];
    return [[tags[0], group.total], [tags[1], group.vat], [tags[2], group.amount]] as [string, number][];
  }));
  const activeRates = new Set<number>(groups.filter(group => group.active).map(group => group.rate));
  return GROSS_XML_BUNDLES
    .filter(bundle => bundle.rates.some(rate => activeRates.has(rate)))
    .flatMap(bundle => bundle.tags.map(name => [name, values.get(name) ?? 0] as const));
}
