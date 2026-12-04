"use client";

import { useEffect, useMemo, useState, type ReactNode } from "react";
import { initialInvoice, type InvoiceInput } from "@/lib/softdreams/invoice";
import {
  buildReplacementBody,
  initialReplacement,
  replacementIssues,
  replacementWarnings,
  replacementSample,
  type ReplacementOptions,
} from "@/lib/softdreams/replacement-invoice";
import {
  adjustmentType,
  buildAdjustmentBody,
  adjustmentIssues,
  adjustmentWarnings,
  adjustmentSample,
} from "@/lib/softdreams/adjustment-invoice";
import { switchVatForm } from "@/lib/softdreams/vat-form";
import {
  SPECIAL_INVOICE_TYPES,
  filterStripsByStatus,
  stripDocumentType,
  stripFormIssue,
  stripIsInUse,
  stripKey,
  stripRangeCounts,
  stripVatMode,
  stripYear,
  templateVatMode,
  type InvoiceStrip,
  type RegisteredTemplate,
} from "@/lib/softdreams/invoice-strips";
import { applyInvoiceRange } from "@/lib/softdreams/invoice-range";
import { InvoiceSetupWizard } from "./invoice-setup-wizard";
import { ImportInvoiceForm } from "./import-invoice-form";
import { InvoiceDocumentPreview } from "./invoice-document-preview";
import { focusFormElement, focusXmlFormField, type CorrectiveRequestField } from "./request-xml-preview";
import { InvoiceApiRequestPanel } from "./invoice-api-request-panel";
import { invoiceRequestView } from "@/lib/softdreams/invoice-request-view";
import type { XmlSelection } from "@/lib/softdreams/xml-selection";
import {
  useXmlHighlight,
  computeErrorXmls,
} from "@/lib/softdreams/use-xml-highlight";
import { StyledSelect } from "./styled-select";
import { LiveInvoiceSend } from "./live-invoice-send";
import { AVAILABLE_ADJUST_REPLACE_REASONS } from "@/lib/softdreams/adjust-replace-reasons";

const fieldId = (field: string) =>
  `replacement-field-${encodeURIComponent(field)}`;
export type ReplacementPreview = {
  xml: string;
  request: string;
  originalDate: string;
  pattern: string;
  serial: string;
  specialInvoice: string;
  vatMode: "single" | "multi";
};
type SetupData = {
  strips: InvoiceStrip[];
  registeredTemplates: RegisteredTemplate[];
  stripsLoading: boolean;
  stripsError: string;
};
export function ReplacementSandbox({
  domain,
  onPreview,
  operation = "replace-invoice",
  setup,
}: {
  domain: string;
  onPreview: (preview: ReplacementPreview) => void;
  operation?: "replace-invoice" | "adjust-invoice";
  setup?: SetupData;
}) {
  const adjusting = operation === "adjust-invoice";
  const [invoice, setInvoice] = useState<InvoiceInput>(() => ({
    ...structuredClone(initialInvoice),
    ikey: operation === "adjust-invoice" ? "AUTO_ADJ_0001" : "AUTO_REP_0001",
    products: [
      {
        ...structuredClone(initialInvoice.products[0]),
        name:
          operation === "adjust-invoice"
            ? "Hàng hóa điều chỉnh"
            : "AUTO_Hàng hóa thay thế",
      },
    ],
  }));
  const [options, setOptions] = useState<ReplacementOptions>(() =>
    structuredClone(initialReplacement),
  );
  const [mode, setMode] = useState<"single" | "multi">("single");
  const { focusedXml, setFocusedXml, activeXml, makeFormPanelProps } =
    useXmlHighlight();
  const [explanation, setExplanation] = useState<XmlSelection | null>(null);
  const [rangeType, setRangeType] = useState("");
  const [showAllPatterns, setShowAllPatterns] = useState(false);
  const [selectedStripKey, setSelectedStripKey] = useState("");
  const [setupComplete, setSetupComplete] = useState(false);
  const [templateDetail, setTemplateDetail] =
    useState<RegisteredTemplate | null>(null);
  const [templateLoading, setTemplateLoading] = useState(false);
  const selectedStrip = setup?.strips.find(
    (row) => stripKey(row) === selectedStripKey,
  );
  const visibleStrips = filterStripsByStatus(
    setup?.strips ?? [],
    showAllPatterns,
  );
  const rangeCounts = stripRangeCounts(visibleStrips, "invoice");
  const filteredStrips = visibleStrips
    .filter(
      (row) =>
        stripDocumentType(row) === "invoice" &&
        String(row.specialInvoice ?? 0) === rangeType,
    )
    .sort(
      (a, b) =>
        Number(stripIsInUse(b)) - Number(stripIsInUse(a)) ||
        (stripYear(b.pattern) ?? 0) - (stripYear(a.pattern) ?? 0) ||
        b.startDate.localeCompare(a.startDate),
    );
  const registeredTemplate =
    setup?.registeredTemplates.find(
      (item) =>
        selectedStrip?.registerID && item.id === selectedStrip.registerID,
    ) ??
    setup?.registeredTemplates.find(
      (item) =>
        String(item.InvPattern ?? "").toUpperCase() ===
        String(selectedStrip?.pattern ?? "").toUpperCase(),
    );
  useEffect(() => {
    if (!selectedStrip) return;
    const nextMode =
      templateVatMode(registeredTemplate?.InvoiceView) ??
      stripVatMode(selectedStrip) ??
      "single";
    setInvoice((row) => switchVatForm({
      ...applyInvoiceRange(row, String(selectedStrip.specialInvoice ?? 0)),
      pattern: selectedStrip.pattern,
      serial: selectedStrip.serial || "",
    }, nextMode));
    setMode(nextMode);
  }, [selectedStripKey]);
  useEffect(() => {
    if (!selectedStrip?.pattern) {
      setTemplateDetail(null);
      setTemplateLoading(false);
      return;
    }
    const controller = new AbortController();
    setTemplateDetail(null);
    setTemplateLoading(true);
    fetch(
      `/api/category/getregistertemp?pattern=${encodeURIComponent(selectedStrip.pattern)}`,
      { cache: "no-store", signal: controller.signal },
    )
      .then(async (response) => {
        const data = await response.json();
        if (!response.ok)
          throw new Error(data.message || "Không lấy được chi tiết mẫu.");
        return data.data ?? data.result ?? data;
      })
      .then((data: RegisteredTemplate) => {
        if (!controller.signal.aborted) setTemplateDetail(data);
      })
      .catch(() => {})
      .finally(() => {
        if (!controller.signal.aborted) setTemplateLoading(false);
      });
    return () => controller.abort();
  }, [selectedStrip?.pattern]);
  const update = <K extends keyof ReplacementOptions>(
    key: K,
    value: ReplacementOptions[K],
  ) => setOptions((previous) => ({ ...previous, [key]: value }));
  const requestOptions = useMemo(() => ({
    ...options,
    external: false,
    note: "",
    attachment: "",
    createDocument: false,
    deleteIkey: false,
  }), [options]);
  const body = useMemo(
    () =>
      adjusting
        ? buildAdjustmentBody(invoice, mode, requestOptions)
        : buildReplacementBody(invoice, mode, requestOptions),
    [adjusting, invoice, mode, requestOptions],
  );
  useEffect(
    () =>
      onPreview({
        xml: body.XmlData,
        request: JSON.stringify(body, null, 2),
        originalDate: options.originalDate,
        pattern: invoice.pattern,
        serial: invoice.serial,
        specialInvoice: invoice.specialInvoice,
        vatMode: mode,
      }),
    [
      body,
      options.originalDate,
      invoice.pattern,
      invoice.serial,
      invoice.specialInvoice,
      mode,
      onPreview,
    ],
  );
  const issues = useMemo(
    () =>
      adjusting
        ? adjustmentIssues(invoice, mode, requestOptions)
        : replacementIssues(invoice, mode, requestOptions),
    [adjusting, invoice, mode, requestOptions],
  );
  const errorXmls = useMemo(() => computeErrorXmls(issues, 0), [issues]);
  const warnings = useMemo(
    () =>
      adjusting
        ? adjustmentWarnings(invoice, mode, requestOptions)
        : replacementWarnings(invoice, mode, requestOptions),
    [adjusting, invoice, mode, requestOptions],
  );
  const handleXmlSelection = (next: XmlSelection) => {
    setFocusedXml(next);
    setExplanation(next);
    requestAnimationFrame(() =>
      focusXmlFormField(
        document.querySelector<HTMLElement>(".replacement-sandbox .form-panel"),
        next,
        {
          InvNo: fieldId("invNo"),
          AdjustReplaceReasonCode: fieldId("reasonCode"),
          Type: fieldId("type"),
        },
      ),
    );
  };
  const handleRequestFieldSelection = (requestField: CorrectiveRequestField) => {
    setFocusedXml(null);
    setExplanation(null);
    requestAnimationFrame(() => {
      const target = requestField === "Ikey"
        ? document.getElementById(fieldId("originalIkey"))
        : document.querySelector<HTMLElement>(".replacement-sandbox .onboarding-strip-select") ?? document.getElementById(fieldId("pattern"));
      focusFormElement(target);
    });
  };
  const field = (
    key: string,
    label: string,
    control: ReactNode,
    hint?: string,
  ) => {
    const xmlTag = (
      {
        invNo: "InvNo",
        reasonCode: "AdjustReplaceReasonCode",
        type: "Type",
      } as Record<string, string>
    )[key];
    return (
      <label
        key={key}
        id={fieldId(key)}
        className="field"
        data-xml-tag={xmlTag}
        data-xml-scope={xmlTag ? "invoice" : undefined}
        data-invalid={issues.some((issue) => issue.field === key) || undefined}
      >
        <span>
          {label}
        </span>
        {control}
        {hint && <small className="import-input-rule">{hint}</small>}
        {issues
          .filter((issue) => issue.field === key)
          .map((issue, i) => (
            <small className="field-validation-message" key={i}>
              {issue.message}
            </small>
          ))}
      </label>
    );
  };
  const input = (
    key: "originalIkey" | "invNo",
  ) => (
    <input
      value={options[key]}
      onChange={(event) => update(key, event.target.value)}
    />
  );
  return (
    <section className="replacement-sandbox">
      <header className="replacement-heading">
        {/* <h1>
          API{" "}
          {adjusting
            ? "adjustInvoice — Điều chỉnh"
            : "replaceInvoice — Thay thế"}{" "}
          hóa đơn
        </h1>
        <p>
          {adjusting
            ? "Nhập phần chênh lệch cần điều chỉnh; số tiền dương là tăng, âm là giảm, bằng 0 là điều chỉnh thông tin. API cấp số, ký và phát hành ngay."
            : "Lập hóa đơn mới thay cho hóa đơn đã phát hành bị sai, rồi cấp số, ký số và phát hành ngay."}{" "}
          Chỉ dùng cho công ty ký server, không bật chế độ duyệt hóa đơn. Mỗi
          lần chỉ làm một hóa đơn.
        </p> */}
      </header>
      {setup && (
        <fieldset
          className="invoice-setup-panel"
          disabled={setup.stripsLoading}
        >
          <InvoiceSetupWizard
            rangeType={rangeType}
            strips={filteredStrips}
            rangeCounts={rangeCounts}
            registeredTemplates={setup.registeredTemplates}
            tenant={new URL(domain).hostname.replace(/\.softdreams\.vn$/, "")}
            showAllPatterns={showAllPatterns}
            onShowAllPatternsChange={(next) => {
              setShowAllPatterns(next);
              if (!next && selectedStrip && !stripIsInUse(selectedStrip)) {
                setSelectedStripKey("");
                setSetupComplete(false);
              }
            }}
            selectedStripKey={selectedStripKey}
            selectedStrip={selectedStrip}
            registeredTemplate={registeredTemplate}
            templateDetail={templateDetail}
            loading={setup.stripsLoading}
            templateLoading={templateLoading}
            error={setup.stripsError}
            mode={mode}
            complete={setupComplete}
            onRangeTypeChange={(next) => {
              setRangeType(next);
              setSelectedStripKey("");
              setSetupComplete(false);
            }}
            onStripChange={(next) => {
              setSelectedStripKey(next);
              setSetupComplete(false);
            }}
            onModeChange={(next) => {
              setMode(next);
              setInvoice((row) => switchVatForm(row, next));
              setSetupComplete(false);
            }}
            onContinue={() => {
              if (!selectedStrip || !rangeType || stripFormIssue(selectedStrip))
                return;
              setSetupComplete(true);
              requestAnimationFrame(() =>
                document
                  .getElementById("corrective-invoice-editor")
                  ?.scrollIntoView({ behavior: "smooth", block: "start" }),
              );
            }}
          />
        </fieldset>
      )}
      {(!setup || setupComplete) && (
        <div
          id="corrective-invoice-editor"
          className="builder-layout-v2 builder-split"
        >
          <section className="form-panel" {...makeFormPanelProps(0)}>
            <h3>Hóa đơn gốc cần {adjusting ? "điều chỉnh" : "thay thế"}</h3>
            <div className="form-grid corrective-origin-grid">
              {field(
                "originalIkey",
                `Ikey · Hóa đơn gốc cần ${adjusting ? "điều chỉnh" : "thay thế"}`,
                input("originalIkey"),
                "Dùng để tìm hóa đơn gốc trên hệ thống; khác Ikey của hóa đơn mới bên dưới.",
              )}
            </div>
            <h3>Thông tin {adjusting ? "điều chỉnh" : "thay thế"}</h3>
            <div className={`form-grid corrective-request-grid ${adjusting ? "is-adjustment" : "is-replacement"}`}>
              {!adjusting && !setup &&
                field(
                  "pattern",
                  "Pattern · Dải hóa đơn mới (tùy chọn)",
                  <input
                    value={invoice.pattern}
                    onChange={(event) =>
                      setInvoice({ ...invoice, pattern: event.target.value })
                    }
                  />,
                )}
              {!adjusting && !setup &&
                field(
                  "serial",
                  "Serial · Ký hiệu mới (tùy chọn)",
                  <input
                    value={invoice.serial}
                    onChange={(event) =>
                      setInvoice({ ...invoice, serial: event.target.value })
                    }
                  />,
                )}
              {field(
                "reasonCode",
                "AdjustReplaceReasonCode · Mã lý do",
                <StyledSelect searchable popupClassName="adjust-reason-popup" searchPlaceholder="Tìm mã, lý do hoặc căn cứ..." value={options.reasonCode} onChange={(reasonCode) => update("reasonCode", reasonCode)} options={[
                  { value: "", label: "Không gửi mã lý do" },
                  ...AVAILABLE_ADJUST_REPLACE_REASONS.map((reason) => ({
                    value: reason.code,
                    label: `${reason.code} · ${reason.title.length > 90 ? `${reason.title.slice(0, 87)}…` : reason.title}`,
                    menuLabel: `${reason.code} · ${reason.title}`,
                    description: `${reason.basis}${reason.example ? ` · ${reason.example}` : ""}`,
                    keywords: `${reason.id} ${reason.title} ${reason.basis} ${reason.example}`,
                  })),
                ]} />,
                AVAILABLE_ADJUST_REPLACE_REASONS.find((reason) => reason.code === options.reasonCode)?.basis ?? "Chọn mã lý do theo nghiệp vụ; để trống chỉ khi server có cấu hình mặc định.",
              )}
              {adjusting &&
                field(
                  "type",
                  "Type · Loại điều chỉnh",
                  <output>
                    {adjustmentType(invoice) === 2
                      ? "2 · Điều chỉnh tăng"
                      : adjustmentType(invoice) === 3
                        ? "3 · Điều chỉnh giảm"
                        : "4 · Điều chỉnh thông tin"}
                  </output>,
                  "Tự xác định theo Amount của phần chênh lệch: dương / âm / bằng 0.",
                )}
              {field(
                "invNo",
                "InvNo · Số hóa đơn chờ ký (tùy chọn)",
                input("invNo"),
                "Chỉ dùng cho dải chờ ký của công ty bật InsertToStrip; không thì máy chủ trả 412.",
              )}
              {!adjusting && !setup &&
                field(
                  "mode",
                  "Mẫu thuế",
                  <StyledSelect
                    value={mode}
                    onChange={(next) => {
                      const taxMode = next as "single" | "multi";
                      setMode(taxMode);
                      setInvoice(switchVatForm(invoice, taxMode));
                    }}
                    options={[
                      { value: "single", label: "Mẫu 1 thuế suất" },
                      { value: "multi", label: "Mẫu nhiều thuế suất" },
                    ]}
                  />,
                )}
              {!adjusting && !setup &&
                field(
                  "specialInvoice",
                  "Nhóm hàng hóa của dải mới",
                  <StyledSelect
                    value={invoice.specialInvoice}
                    onChange={(type) =>
                      setInvoice(applyInvoiceRange(invoice, type))
                    }
                    options={SPECIAL_INVOICE_TYPES.filter(
                      (item) => item.value !== "4",
                    )}
                  />,
                  "Phải khớp cấu hình dải trên server; không gửi specialInvoice trong request.",
                )}
            </div>
            <ImportInvoiceForm
              value={invoice}
              onChange={setInvoice}
              mode={mode}
              issues={issues}
              warnings={warnings}
              rootTag={adjusting ? "AdjustInv" : "ReplaceInv"}
              explanation={explanation}
              onCloseExplanation={() => {
                setExplanation(null);
                setFocusedXml(null);
              }}
            />
          </section>
          <section className="right-column">
            <LiveInvoiceSend
              action={operation}
              domain={domain}
              payload={{ invoice, mode, options: requestOptions }}
              issueCount={issues.length}
              label={`Gửi và ${adjusting ? "điều chỉnh" : "thay thế"} hóa đơn`}
            >
              <InvoiceApiRequestPanel
                api={operation}
                domain={domain}
                body={{
                  ...body,
                  XmlData: invoiceRequestView(body.XmlData, [invoice], [mode]),
                }}
                sampleText={JSON.stringify(
                  adjusting
                    ? adjustmentSample(invoice, requestOptions)
                    : replacementSample(invoice, requestOptions),
                  null,
                  2,
                )}
                invoiceCount={1}
                focusedXml={focusedXml}
                errorSelections={errorXmls}
                activeSelection={activeXml}
                onXmlSelection={handleXmlSelection}
                onRequestFieldSelection={handleRequestFieldSelection}
                warning={`API ký số và ${adjusting ? "điều chỉnh" : "thay thế"} thật. Kiểm tra request trước khi gửi.`}
                ariaLabel={`${adjusting ? "Điều chỉnh" : "Thay thế"} hóa đơn`}
                preview={
                  <InvoiceDocumentPreview
                    value={invoice}
                    mode={mode}
                    index={0}
                    replacement={!adjusting}
                    adjustment={adjusting}
                  />
                }
              />
            </LiveInvoiceSend>
          </section>
        </div>
      )}
    </section>
  );
}

export function AdjustmentSandbox(
  props: {
    domain: string;
    onPreview: (preview: ReplacementPreview) => void;
  } & SetupData,
) {
  return (
    <ReplacementSandbox
      domain={props.domain}
      onPreview={props.onPreview}
      operation="adjust-invoice"
      setup={props}
    />
  );
}
