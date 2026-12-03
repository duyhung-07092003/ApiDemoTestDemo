"use client";

import { useState, type ReactNode } from "react";
import { Copy } from "lucide-react";
import type { XmlSelection } from "@/lib/softdreams/xml-selection";
import { formatSoftdreamsRequest, type SoftdreamsApi } from "@/lib/softdreams/request-preview";
import { HighlightedJson } from "./response-panel";
import { HighlightedXml, findRawXmlHighlightRanges, findRawXmlValueRange, xmlSelectionFromClick } from "./request-xml-preview";

type Props = {
  api: SoftdreamsApi;
  domain: string;
  body: { XmlData: string };
  sampleText: string;
  invoiceCount: number;
  focusedXml: XmlSelection | null;
  onXmlSelection: (selection: XmlSelection) => void;
  warning: string;
  ariaLabel: string;
  preview: ReactNode;
  sampleDetails?: ReactNode;
};

export function InvoiceApiRequestPanel({ api, domain, body, sampleText, invoiceCount, focusedXml, onXmlSelection, warning, ariaLabel, preview, sampleDetails }: Props) {
  const [tab, setTab] = useState<"request" | "xml" | "preview" | "sample">("request");
  const [copyStatus, setCopyStatus] = useState("");
  const request = formatSoftdreamsRequest(domain, api, body);
  const copy = async () => {
    const value = tab === "xml" ? body.XmlData : tab === "sample" ? sampleText : request;
    try {
      if (navigator.clipboard && window.isSecureContext) await navigator.clipboard.writeText(value);
      else {
        const active = document.activeElement as HTMLElement | null;
        const buffer = document.createElement("textarea");
        buffer.value = value;
        buffer.readOnly = true;
        buffer.style.cssText = "position:fixed;opacity:0;left:0;top:0";
        document.body.appendChild(buffer);
        try { buffer.select(); if (!document.execCommand("copy")) throw new Error("copy"); }
        finally { buffer.remove(); active?.focus({ preventScroll: true }); }
      }
      setCopyStatus("Đã sao chép");
    } catch { setCopyStatus("Không sao chép được; hãy chọn nội dung để sao chép thủ công."); }
  };
  return <section className="response-card request-preview-card" onClick={event => {
    const selection = xmlSelectionFromClick(event.target, invoiceCount);
    if (selection) onXmlSelection(selection);
  }}>
    <div className="replacement-warning" role="note">{warning}</div>
    <div className="result-tabs" role="tablist" aria-label={ariaLabel}>
      {([ ["request", "Request đầy đủ"], ["xml", "XmlData"], ["preview", "Hóa đơn xem trước"], ["sample", "Phản hồi mẫu"] ] as const).map(([id, label]) => <button key={id} type="button" role="tab" aria-selected={tab === id} onClick={() => setTab(id)}>{label}</button>)}
      <button type="button" className="copy-button" onClick={copy}><Copy size={14} />Sao chép</button>
    </div>
    {tab === "preview" ? preview : <pre className="request-preview">{tab === "xml"
      ? <HighlightedXml text={body.XmlData} selection={focusedXml} />
      : <HighlightedJson text={tab === "sample" ? sampleText : request} highlightRanges={tab === "request" ? findRawXmlHighlightRanges(request, body.XmlData, focusedXml) : []} displayNewlinesRange={tab === "request" ? findRawXmlValueRange(request, body.XmlData) : undefined} />}</pre>}
    {(tab === "request" || tab === "xml") && <p className="request-xml-hint">Bấm vào thẻ XML để đến ô nhập tương ứng.</p>}
    {tab === "sample" && sampleDetails}
    {copyStatus && <p role="status" className="live-copy-status">{copyStatus}</p>}
  </section>;
}
