"use client";

import { useState } from "react";
import { Check, Copy } from "lucide-react";
import { HighlightedJson } from "./response-panel";
import { LiveInvoiceSend } from "./live-invoice-send";
import { focusFormElement } from "./request-xml-preview";
import { InvoiceSetupWizard } from "./invoice-setup-wizard";
import {
  filterStripsByStatus,
  stripDocumentType,
  stripFormIssue,
  stripIsInUse,
  stripKey,
  stripRangeCounts,
  stripYear,
  type InvoiceStrip,
  type RegisteredTemplate,
} from "@/lib/softdreams/invoice-strips";
import {
  buildCancelInvoiceBody,
  cancelInvoiceIssues,
  cancelInvoiceWarnings,
  initialCancelInvoice,
  type CancelInvoiceInput,
} from "@/lib/softdreams/cancel-invoice";
import { formatSoftdreamsRequest } from "@/lib/softdreams/request-preview";

const fields = ["ikey", "pattern"] as const;
type Field = (typeof fields)[number];
type SetupData = {
  strips: InvoiceStrip[];
  registeredTemplates: RegisteredTemplate[];
  stripsLoading: boolean;
  stripsError: string;
};

const sampleResponse = [
  "Hủy thật · HTTP 200",
  JSON.stringify({ Status: 2, Message: "Ok" }, null, 2),
  "",
  "Tự chuyển thành thay thế · HTTP 200",
  JSON.stringify(
    {
      Status: 2,
      Message: "Ok",
      Data: { KeyInvoiceNo: { "IKEY-MOI-TU-SINH": "0000123" } },
    },
    null,
    2,
  ),
  "",
  "Lỗi thường gặp: 400 Ikey trống hoặc dải không khả dụng; 404 hóa đơn không tồn tại; 409 trạng thái hoặc kết quả CQT không cho phép hủy.",
].join("\n");

async function copyText(value: string) {
  if (navigator.clipboard && window.isSecureContext) {
    await navigator.clipboard.writeText(value);
    return;
  }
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
  }
}

export function CancelInvoiceSandbox({
  domain,
  strips,
  registeredTemplates,
  stripsLoading,
  stripsError,
}: { domain: string } & SetupData) {
  const [input, setInput] = useState<CancelInvoiceInput>(initialCancelInvoice);
  const [rangeType, setRangeType] = useState("");
  const [selectedStripKey, setSelectedStripKey] = useState("");
  const [showAllPatterns, setShowAllPatterns] = useState(false);
  const [setupComplete, setSetupComplete] = useState(false);
  const [tab, setTab] = useState<"request" | "sample">("request");
  const [selectedField, setSelectedField] = useState<Field | null>(null);
  const [copyStatus, setCopyStatus] = useState("");
  const selectedStrip = strips.find(
    (strip) => stripKey(strip) === selectedStripKey,
  );
  const visibleStrips = filterStripsByStatus(strips, showAllPatterns);
  const rangeCounts = stripRangeCounts(visibleStrips, "invoice");
  const filteredStrips = visibleStrips
    .filter(
      (strip) =>
        stripDocumentType(strip) === "invoice" &&
        String(strip.specialInvoice ?? 0) === rangeType,
    )
    .sort(
      (a, b) =>
        Number(stripIsInUse(b)) - Number(stripIsInUse(a)) ||
        (stripYear(b.pattern) ?? 0) - (stripYear(a.pattern) ?? 0) ||
        b.startDate.localeCompare(a.startDate),
    );
  const registeredTemplate =
    registeredTemplates.find(
      (item) =>
        selectedStrip?.registerID && item.id === selectedStrip.registerID,
    ) ??
    registeredTemplates.find(
      (item) =>
        String(item.InvPattern ?? "").toUpperCase() ===
        String(selectedStrip?.pattern ?? "").toUpperCase(),
    );
  const body = buildCancelInvoiceBody(input);
  const request = formatSoftdreamsRequest(domain, "cancel-invoice", body);
  const issues = cancelInvoiceIssues(input);
  const warnings = cancelInvoiceWarnings(input);
  const focusPatternSelection = () =>
    focusFormElement(
      document.querySelector<HTMLElement>(
        ".cancel-sandbox .onboarding-strip-select",
      ),
    );
  const bodyStart = request.indexOf("\n\n") + 2;
  const requestRanges = fields.flatMap((field) => {
    const name = field === "ikey" ? "Ikey" : "Pattern";
    const start = request.indexOf(`  "${name}":`, bodyStart);
    if (start < 0) return [];
    const lineEnd = request.indexOf("\n", start);
    const keyEnd = start + `  "${name}":`.length;
    const stateClass =
      selectedField === field
        ? "json-focus "
        : field === "ikey" && issues.length
          ? "json-error "
          : "";
    return [
      {
        start,
        end: keyEnd,
        className: `${stateClass}cancel-request-field`,
        requestField: field,
        preserveSyntaxColor: !stateClass,
      },
      {
        start: keyEnd,
        end: lineEnd < 0 ? request.length : lineEnd,
        className: "cancel-request-field",
        requestField: field,
        preserveSyntaxColor: true,
      },
    ];
  });

  const update = (field: "ikey", value: string) => {
    setInput((previous) => ({ ...previous, [field]: value }));
    setSelectedField(field);
  };
  const copy = async (value: string, label: string) => {
    try {
      await copyText(value);
      setCopyStatus(`Đã sao chép ${label}.`);
    } catch {
      setCopyStatus(
        "Không sao chép được; hãy chọn nội dung và sao chép thủ công.",
      );
    }
  };
  const selectRequestField = (target: EventTarget) => {
    const field =
      target instanceof Element
        ? target.closest<HTMLElement>("[data-request-field]")?.dataset
            .requestField
        : undefined;
    if (field !== "ikey" && field !== "pattern") return;
    setSelectedField(field);
    requestAnimationFrame(() =>
      field === "pattern"
        ? focusPatternSelection()
        : focusFormElement(document.getElementById(`cancel-field-${field}`)),
    );
  };

  return (
    <section className="cancel-sandbox">
      <fieldset
        className="invoice-setup-panel cancel-setup-panel"
        disabled={stripsLoading}
      >
        <InvoiceSetupWizard
          rangeType={rangeType}
          strips={filteredStrips}
          rangeCounts={rangeCounts}
          registeredTemplates={registeredTemplates}
          tenant={new URL(domain).hostname.replace(/\.softdreams\.vn$/, "")}
          showAllPatterns={showAllPatterns}
          onShowAllPatternsChange={(next) => {
            setShowAllPatterns(next);
            if (!next && selectedStrip && !stripIsInUse(selectedStrip)) {
              setSelectedStripKey("");
              setInput((previous) => ({
                ...previous,
                pattern: "",
              }));
              setSetupComplete(false);
            }
          }}
          selectedStripKey={selectedStripKey}
          selectedStrip={selectedStrip}
          registeredTemplate={registeredTemplate}
          loading={stripsLoading}
          templateLoading={false}
          error={stripsError}
          mode="single"
          complete={setupComplete}
          showVatMode={false}
          continueLabel="Tiếp tục: mở form hủy"
          onRangeTypeChange={(next) => {
            setRangeType(next);
            setSelectedStripKey("");
            setInput((previous) => ({ ...previous, pattern: "" }));
            setSetupComplete(false);
          }}
          onStripChange={(next) => {
            const strip = strips.find((item) => stripKey(item) === next);
            setSelectedStripKey(next);
            setInput((previous) => ({
              ...previous,
              pattern: strip?.pattern ?? "",
            }));
            setSelectedField("pattern");
            setSetupComplete(false);
          }}
          onModeChange={() => {}}
          onContinue={() => {
            if (!selectedStrip || !rangeType || stripFormIssue(selectedStrip))
              return;
            setSetupComplete(true);
            requestAnimationFrame(() =>
              document
                .getElementById("cancel-invoice-editor")
                ?.scrollIntoView({ behavior: "smooth", block: "start" }),
            );
          }}
        />
      </fieldset>
      {setupComplete && (
        <div
          id="cancel-invoice-editor"
          className="builder-layout-v2 builder-split"
        >
          <section className="form-panel cancel-form-panel">
            <div className="card-title">
              <span className="step-number">01</span>
              <div>
                <h2>Thông tin request</h2>
                <p>
                  API nhận JSON, không có XmlData; mẫu thuế của dải không ảnh
                  hưởng việc hủy.
                </p>
              </div>
            </div>
            <div className="form-grid cancel-field-grid">
              <label
                id="cancel-field-ikey"
                className="field"
                data-invalid={issues.length > 0 || undefined}
              >
                <span>
                  Ikey · Khóa tích hợp của hóa đơn cần hủy{" "}
                  <b className="required-star" aria-label="bắt buộc">
                    *
                  </b>
                </span>
                <input
                  value={input.ikey}
                  placeholder="INV-0001"
                  onChange={(event) => update("ikey", event.target.value)}
                  onFocus={() => setSelectedField("ikey")}
                />
                <small className="import-input-rule">
                  Là mã (Ikey) bạn đã đặt khi tạo hóa đơn.
                </small>
                {issues.map((issue) => (
                  <small className="field-validation-message" key={issue.field}>
                    {issue.message}
                  </small>
                ))}
              </label>
            </div>
            <div
              className={`cancel-check ${issues.length ? "has-error" : "is-valid"}`}
              role="status"
            >
              {issues.length ? (
                <>
                  <strong>{issues[0].message}</strong>
                  <span>HTTP 400 · Mã 102</span>
                </>
              ) : (
                <>
                  <strong>
                    <Check size={15} /> Request hợp lệ
                  </strong>
                  <span>Chỉ kiểm tra dữ liệu có thể biết tại form.</span>
                </>
              )}
              {warnings.map((warning) => (
                <p key={warning}>{warning}</p>
              ))}
            </div>
          </section>
          <section className="right-column">
            <LiveInvoiceSend action="cancel-invoice" domain={domain} payload={input} issueCount={issues.length} label="Gửi và hủy hóa đơn">
              <p className="cancel-send-note">
                Máy chủ quyết định hủy thẳng, tự thay thế giá trị 0 hoặc từ chối
                theo trạng thái hóa đơn và kết quả CQT. Form chỉ biết kết quả sau
                khi gửi; kiểm tra Ikey và Pattern trước khi thực hiện.
              </p>
            <section
              className="response-card request-preview-card"
              onClick={(event) => selectRequestField(event.target)}
            >
              <div className="response-top">
                <div className="card-title">
                  <span className="step-number">02</span>
                  <div>
                    <h2>Request mẫu (chỉ xem)</h2>
                    <p>
                      Body được tạo từ form; Authentication được tạo trên server khi gửi.
                    </p>
                  </div>
                </div>
              </div>
              <div
                className="result-tabs"
                role="tablist"
                aria-label="Request hủy hóa đơn"
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={tab === "request"}
                  onClick={() => setTab("request")}
                >
                  Request đầy đủ
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={tab === "sample"}
                  onClick={() => setTab("sample")}
                >
                  Phản hồi mẫu
                </button>
                <div className="result-spacer" />
                {tab === "request" && (
                  <button
                    type="button"
                    className="copy-button"
                    onClick={() =>
                      copy(JSON.stringify(body, null, 2), "body JSON")
                    }
                  >
                    <Copy size={14} />
                    Sao chép body
                  </button>
                )}
              </div>
              {tab === "request" ? (
                <>
                  <pre className="request-preview">
                    <HighlightedJson
                      text={request}
                      highlightRanges={requestRanges}
                    />
                  </pre>
                  <p className="request-xml-hint">
                    Bấm vào Ikey để đến ô nhập, hoặc Pattern để đổi dải phía trên.
                  </p>
                </>
              ) : (
                <pre className="request-preview cancel-sample-response">
                  <HighlightedJson text={sampleResponse} />
                </pre>
              )}
              {copyStatus && (
                <p role="status" className="live-copy-status">
                  {copyStatus}
                </p>
              )}
            </section>
            </LiveInvoiceSend>
          </section>
        </div>
      )}
    </section>
  );
}
