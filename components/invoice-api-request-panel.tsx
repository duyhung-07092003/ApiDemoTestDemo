"use client";

import { useState, type ReactNode } from "react";
import { ArrowUpRight, Copy } from "lucide-react";
import type { XmlSelection } from "@/lib/softdreams/xml-selection";
import {
  formatSoftdreamsRequest,
  softdreamsApiUrl,
  type SoftdreamsApi,
} from "@/lib/softdreams/request-preview";
import { HighlightedJson } from "./response-panel";
import { LiveInvoiceSendAction } from "./live-invoice-send";
import {
  HighlightedXml,
  findCorrectiveRequestFieldRanges,
  findRawXmlHighlightRanges,
  findRawXmlValueRange,
  xmlSelectionFromClick,
  type CorrectiveRequestField,
} from "./request-xml-preview";

type Props = {
  api: SoftdreamsApi;
  domain: string;
  body: { XmlData: string };
  sampleText: string;
  invoiceCount: number;
  focusedXml: XmlSelection | null;
  errorSelections?: XmlSelection[];
  activeSelection?: XmlSelection | null;
  onXmlSelection: (selection: XmlSelection) => void;
  onRequestFieldSelection?: (field: CorrectiveRequestField) => void;
  warning: string;
  ariaLabel: string;
  preview: ReactNode;
  sampleDetails?: ReactNode;
  notice?: ReactNode;
  showSample?: boolean;
  requestAction?: ReactNode;
};

export function RequestEndpoint({
  api,
  domain,
}: {
  api: SoftdreamsApi;
  domain: string;
}) {
  const url = softdreamsApiUrl(domain, api);
  return (
    <p className="request-header-endpoint">
      {/* <span className="method-badge-sm post">POST</span> */}
      <code title={url}>{url}</code>
    </p>
  );
}

export function InvoiceApiRequestPanel({
  api,
  domain,
  body,
  sampleText,
  invoiceCount,
  focusedXml,
  errorSelections,
  activeSelection,
  onXmlSelection,
  onRequestFieldSelection,
  warning,
  ariaLabel,
  preview,
  sampleDetails,
  notice,
  showSample = true,
  requestAction,
}: Props) {
  const [tab, setTab] = useState<"request" | "xml" | "preview" | "sample">(
    "request",
  );
  const [copyStatus, setCopyStatus] = useState("");
  const [selectedRequestField, setSelectedRequestField] =
    useState<CorrectiveRequestField | null>(null);
  const request = formatSoftdreamsRequest(domain, api, body);
  const correctiveRequest =
    api === "replace-invoice" || api === "adjust-invoice";
  const hasOriginalIkey = correctiveRequest && "Ikey" in body;
  const copy = async () => {
    const value =
      tab === "xml" ? body.XmlData : tab === "sample" ? sampleText : request;
    try {
      if (navigator.clipboard && window.isSecureContext)
        await navigator.clipboard.writeText(value);
      else {
        const active = document.activeElement as HTMLElement | null;
        const buffer = document.createElement("textarea");
        buffer.value = value;
        buffer.readOnly = true;
        buffer.style.cssText = "position:fixed;opacity:0;left:0;top:0";
        document.body.appendChild(buffer);
        try {
          buffer.select();
          if (!document.execCommand("copy")) throw new Error("copy");
        } finally {
          buffer.remove();
          active?.focus({ preventScroll: true });
        }
      }
      setCopyStatus("Đã sao chép");
    } catch {
      setCopyStatus(
        "Không sao chép được; hãy chọn nội dung để sao chép thủ công.",
      );
    }
  };
  return (
    <section
      className="response-card request-preview-card"
      onClick={(event) => {
        const requestField =
          event.target instanceof Element
            ? event.target.closest<HTMLElement>("[data-request-field]")?.dataset
                .requestField
            : undefined;
        if (requestField === "Ikey" || requestField === "Pattern") {
          setSelectedRequestField(requestField);
          onRequestFieldSelection?.(requestField);
          return;
        }
        const selection = xmlSelectionFromClick(event.target, invoiceCount);
        if (selection) onXmlSelection(selection);
      }}
    >
      <div className="response-top">
        <div className="card-title">
          <span className="step-number">03</span>
          <div>
            <h2>Request mẫu (chỉ xem)</h2>
            <RequestEndpoint api={api} domain={domain} />
          </div>
        </div>
        {requestAction ?? <LiveInvoiceSendAction />}
      </div>
      {warning && (
        <div className="replacement-warning" role="note">
          {warning}
        </div>
      )}
      {correctiveRequest && (
        <div
          className="corrective-ikey-legend"
          aria-label="Phân biệt Ikey trong request"
        >
          {hasOriginalIkey && (
            <span className="corrective-original-ikey">
              Ikey hóa đơn gốc · JSON
            </span>
          )}
          <span className="corrective-new-ikey">Ikey hóa đơn mới · XML</span>
        </div>
      )}
      <div className="result-tabs" role="tablist" aria-label={ariaLabel}>
        {(
          [
            ["request", "Request đầy đủ"],
            ["xml", "XmlData"],
            ["preview", "Hóa đơn xem trước"],
            ["sample", "Phản hồi mẫu"],
          ] as const
        )
          .filter(([id]) => showSample || id !== "sample")
          .map(([id, label]) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={tab === id}
              onClick={() => setTab(id)}
            >
              {label}
            </button>
          ))}
        <div className="result-spacer" />
        {tab !== "preview" && (
          <button type="button" className="copy-button" onClick={copy}>
            <Copy size={14} />
            Sao chép
          </button>
        )}
      </div>
      {notice}
      {tab === "preview" ? (
        preview
      ) : (
        <pre className="request-preview">
          {tab === "xml" ? (
            <HighlightedXml
              text={body.XmlData}
              selection={focusedXml}
              errorSelections={errorSelections}
              activeSelection={activeSelection}
            />
          ) : (
            <HighlightedJson
              text={tab === "sample" ? sampleText : request}
              highlightRanges={
                tab === "request"
                  ? [
                      ...findRawXmlHighlightRanges(
                        request,
                        body.XmlData,
                        focusedXml,
                        errorSelections,
                        activeSelection,
                      ),
                      ...(correctiveRequest
                        ? findCorrectiveRequestFieldRanges(
                            request,
                            selectedRequestField,
                          )
                        : []),
                    ]
                  : []
              }
              displayNewlinesRange={
                tab === "request"
                  ? findRawXmlValueRange(request, body.XmlData)
                  : undefined
              }
            />
          )}
        </pre>
      )}
      {(tab === "request" || tab === "xml") && (
        <p className="request-xml-hint">
          {correctiveRequest && tab === "request"
            ? "Bấm vào Ikey, Pattern hoặc thẻ XML để đến ô nhập tương ứng."
            : "Bấm vào thẻ XML để đến ô nhập tương ứng."}
        </p>
      )}
      {tab === "sample" && sampleDetails}
      {copyStatus && (
        <p role="status" className="live-copy-status">
          {copyStatus}
        </p>
      )}
      <div className="response-footer">
        <span>
          <span className="live-pulse" /> Request preview
        </span>
        <span>
          Tạo từ biểu mẫu phía trên <ArrowUpRight size={12} />
        </span>
      </div>
    </section>
  );
}
