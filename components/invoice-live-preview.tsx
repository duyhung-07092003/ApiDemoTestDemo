"use client";

import { useMemo } from "react";
import { InvoiceTemplatePreview } from "./invoice-template-preview";
import { InvoiceDocumentPreview } from "./invoice-document-preview";
import { calculateInvoice, calculateProduct, type InvoiceInput } from "@/lib/softdreams/invoice";
import { toHtmlVatInvoice } from "@/lib/softdreams/html-invoice";
import { multiVatGrossGroups } from "@/lib/softdreams/multi-vat";
import type { RegisteredTemplate } from "@/lib/softdreams/invoice-strips";

export function InvoiceLivePreview({ value, mode, index, template, loading, issuing = false }: {
  value: InvoiceInput; mode: "single" | "multi"; index: number;
  template?: RegisteredTemplate | null; loading: boolean; issuing?: boolean;
}) {
  const preview = useMemo(() => {
    if (typeof DOMParser === "undefined" || !template?.XmlData || !template.XsltData) return null;
    const xml = new DOMParser().parseFromString(template.XmlData, "application/xml");
    if (xml.querySelector("parsererror") || !xml.querySelector("HDon > DLHDon")) return null;
    const normalized = toHtmlVatInvoice(value, mode);
    const totals = calculateInvoice(normalized);
    const set = (parent: Element | null, name: string, content: unknown) => {
      if (!parent) return;
      let node = Array.from(parent.children).find(child => child.localName === name);
      if (!node) { node = xml.createElement(name); parent.appendChild(node); }
      node.textContent = String(content ?? "");
    };
    const general = xml.querySelector("DLHDon > TTChung");
    set(general, "KHMSHDon", value.pattern.slice(0, 1));
    set(general, "KHHDon", value.serial || value.pattern.slice(1));
    set(general, "SHDon", "");
    set(general, "NLap", value.date || new Date().toLocaleDateString("en-CA"));
    set(general, "DVTTe", value.currency);
    set(general, "HTTToan", value.payment);
    set(general, "TGia", value.exchangeRate);
    const buyer = xml.querySelector("NDHDon > NMua");
    for (const [name, content] of Object.entries({ Ten: value.customer, HVTNMHang: value.buyer, MST: value.tax.replace(/\s/g, ""), DChi: value.address, SDThoai: value.phone })) set(buyer, name, content);
    const products = xml.querySelector("NDHDon > DSHHDVu");
    if (products) {
      products.replaceChildren();
      normalized.products.forEach((product, i) => {
        const row = xml.createElement("HHDVu");
        const amounts = calculateProduct(product, value.currency);
        const rate = product.vat === -3 ? `${product.vatRateOther}%` : product.vat < 0 ? ({ [-1]: "KCT", [-2]: "KKKNT", [-5]: "CTTC", [-6]: "KTPVDC", [-7]: "KTGTT" } as Record<number, string>)[product.vat] : `${product.vat}%`;
        for (const [name, content] of Object.entries({ TChat: product.feature || "1", STT: i + 1, MHHDVu: product.code, THHDVu: product.name, DVTinh: product.unit, SLuong: product.quantity, DGia: product.price, TLCKhau: product.discount, STCKhau: product.discountAmount, ThTien: amounts.total, TSuat: rate, TThue: amounts.vatAmount, TTien: amounts.amount })) set(row, name, content);
        products.appendChild(row);
      });
    }
    const payment = xml.querySelector("NDHDon > TToan");
    for (const [name, content] of Object.entries({ TgTCThue: totals.total, TgTThue: totals.vat, TgTTTBSo: totals.amount, TgTTTBChu: value.amountInWords })) set(payment, name, content);
    const groups = payment?.querySelector("THTTLTSuat");
    if (groups) {
      groups.replaceChildren();
      multiVatGrossGroups(normalized, mode).filter(group => group.active).forEach(group => {
        const row = xml.createElement("LTSuat");
        set(row, "TSuat", group.rate >= 0 ? `${group.rate}%` : group.rate === -1 ? "KCT" : group.rate === -2 ? "KKKNT" : "KHAC");
        set(row, "ThTien", group.total); set(row, "TThue", group.vat);
        groups.appendChild(row);
      });
    }
    // A preview must never reuse sample invoice numbers or sample signatures.
    xml.querySelectorAll("DSCKS, MCCQT").forEach(node => node.remove());
    return { ...template, XmlData: new XMLSerializer().serializeToString(xml) };
  }, [template, value, mode]);
  if (loading) return <p className="template-preview-loading">Đang tải mẫu in của dải…</p>;
  if (preview) return <InvoiceTemplatePreview embedded template={preview} pattern={value.pattern} onClose={() => {}} />;
  return <><p className="template-preview-loading">Chưa có mẫu in phù hợp để dựng từ API. Dưới đây là bản đối chiếu dữ liệu đang nhập.</p><InvoiceDocumentPreview value={value} mode={mode} index={index} issuing={issuing} /></>;
}
