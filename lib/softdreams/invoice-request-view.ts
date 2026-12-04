import type { InvoiceInput } from "./invoice";
import { toHtmlVatInvoice, type InvoiceVatMode } from "./html-invoice";
import { GROSS_XML_TAGS } from "./invoice-gross";
import { multiVatGrossGroups } from "./multi-vat";
import { requiresListAttachment } from "./list-attachment";

// This projects generated XML for the request viewer. The send/validation path
// continues to use the complete server bundles and omit empty optional values.
export function invoiceRequestView(
  xml: string,
  invoices: InvoiceInput[],
  modes: InvoiceVatMode[],
) {
  let invoiceIndex = 0;
  return xml.replace(
    /<(Invoice|ReplaceInv|AdjustInv)>([\s\S]*?)<\/\1>/g,
    (element, root: string, content: string) => {
      const value = invoices[invoiceIndex];
      const mode = modes[invoiceIndex++] ?? "single";
      if (!value) return element;
      const active = new Set(
        multiVatGrossGroups(toHtmlVatInvoice(value, mode), mode)
          .filter((group) => group.active)
          .flatMap((group) => GROSS_XML_TAGS[group.rate]),
      );
      for (const name of Object.values(GROSS_XML_TAGS).flat()) {
        if (!active.has(name))
          content = content.replace(
            new RegExp(
              `^[ \\t]*<${name}>[^<]*<\\/${name}>[ \\t]*\\r?\\n?`,
              "gm",
            ),
            "",
          );
      }
      let productIndex = 0;
      content = content.replace(
        /<Product>([\s\S]*?)<\/Product>/g,
        (_element, fields: string) => {
          const product = value.products[productIndex++];
          const tags = [
            "Code",
            "ProdUnit",
            ...(product?.feature === "5" ? ["Extra"] : []),
          ];
          const indent = root === "Invoice" ? "          " : "      ";
          for (const name of tags)
            if (!fields.includes(`<${name}>`))
              fields = fields.trimEnd() + `\n${indent}<${name}></${name}>\n`;
          return `<Product>${fields.trimEnd()}\n${root === "Invoice" ? "        " : "    "}</Product>`;
        },
      );
      content = content.replace(
        /<InvoiceFee>([\s\S]*?)<\/InvoiceFee>/g,
        (_element, fields: string) => {
          const indent = root === "Invoice" ? "          " : "      ";
          for (const name of [
            "Name",
            "Amount",
            "FeeRate",
            "VATRate",
            "VATRateOther",
            "VATAmount",
            "TotalCharge",
          ]) {
            if (!fields.includes(`<${name}>`))
              fields = fields.trimEnd() + `\n${indent}<${name}></${name}>\n`;
          }
          return `<InvoiceFee>${fields.trimEnd()}\n${root === "Invoice" ? "        " : "    "}</InvoiceFee>`;
        },
      );
      const buyerTags = [
        "CusIdentification",
        "CusPhone",
        ...(value.specialInvoice !== "0"
          ? ["ProvinceCode", "ProvinceName", "CommuneCode", "CommuneName"]
          : []),
      ];
      const locationTags = ["LocationCode", "LocationName", "LocationAddress"];
      const showBuyer =
        value.showExtraBuyer ||
        value.specialInvoice === "1" ||
        [
          value.identification,
          value.phone,
          ...(value.specialInvoice !== "0"
            ? [
                value.provinceCode,
                value.provinceName,
                value.communeCode,
                value.communeName,
              ]
            : []),
        ].some(Boolean);
      const showLocation =
        value.showBusinessLocation ||
        [value.locationCode, value.locationName, value.locationAddress].some(
          Boolean,
        );
      const tags = [
        "Ikey",
        "CusName",
        "Buyer",
        "CusTaxCode",
        "CusAddress",
        "PaymentMethod",
        "ArisingDate",
        "CurrencyUnit",
        "ExchangeRate",
        "Total",
        "VATAmount",
        "Amount",
        "AmountInWords",
        ...(requiresListAttachment(value)
          ? ["ListAttachNum", "ListAttachDate"]
          : []),
        ...(showBuyer ? buyerTags : []),
        ...(showLocation ? locationTags : []),
        ...(value.pattern.trim().toUpperCase()[4] === "M"
          ? ["TaxAuthorityCode"]
          : []),
        ...(root !== "Invoice"
          ? ["AdjustReplaceReasonCode", "InvNo"]
          : "issueInvNo" in value
            ? ["InvNo"]
            : []),
      ];
      const invoiceFields = content
        .replace(/<Products>[\s\S]*?<\/Products>/, "")
        .replace(/<InvoiceFees>[\s\S]*?<\/InvoiceFees>/, "");
      const missing = tags.filter(
        (name) => !invoiceFields.includes(`<${name}>`),
      );
      content = content.replace(
        /([ \t]*)<Products>/,
        (opening, indent) =>
          missing.map((name) => `${indent}<${name}></${name}>\n`).join("") +
          opening,
      );
      return `<${root}>${content}</${root}>`;
    },
  );
}
