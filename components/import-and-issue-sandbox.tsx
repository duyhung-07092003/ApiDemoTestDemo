"use client";

import { useEffect, useMemo, useState } from "react";
import { Trash2, WandSparkles } from "lucide-react";
import { initialInvoice, createEmptyInvoice, calculateInvoice } from "@/lib/softdreams/invoice";
import { MAX_INVOICES_PER_REQUEST, SHARED_INVOICE_FIELDS, createInvoiceIkey } from "@/lib/softdreams/invoice-batch";
import { InvoiceBatchManager, type InvoiceListFilter } from "./invoice-batch-manager";
import { issueBody, issueInvoiceIssues, issueWarnings, type IssueInvoice, type VatMode } from "@/lib/softdreams/import-and-issue";
import { switchVatForm } from "@/lib/softdreams/vat-form";
import { applyInvoiceRange } from "@/lib/softdreams/invoice-range";
import { filterStripsByStatus, stripDocumentType, stripFormIssue, stripIsInUse, stripKey, stripRangeCounts, stripVatMode, stripYear, templateVatMode, type InvoiceStrip, type RegisteredTemplate } from "@/lib/softdreams/invoice-strips";
import { ImportInvoiceForm } from "./import-invoice-form";
import { InvoiceSetupWizard } from "./invoice-setup-wizard";
import { InvoiceLivePreview } from "./invoice-live-preview";
import { focusXmlFormField } from "./request-xml-preview";
import { InvoiceApiRequestPanel } from "./invoice-api-request-panel";
import { invoiceRequestView } from "@/lib/softdreams/invoice-request-view";
import type { XmlSelection } from "@/lib/softdreams/xml-selection";
import { useXmlHighlight, computeErrorXmls } from "@/lib/softdreams/use-xml-highlight";
import { LiveInvoiceSend } from "./live-invoice-send";

export type IssuePreview = { xml: string; request: string; pattern: string; serial: string; specialInvoice: string; vatMode: VatMode; vatModes: VatMode[] };
const makeInvoice = (index: number): IssueInvoice => ({ ...structuredClone(initialInvoice), ikey: `AUTO_ISSUE_${String(index + 1).padStart(4, "0")}`, issueInvNo: "", products: [{ ...structuredClone(initialInvoice.products[0]), name: "AUTO_Hàng hóa thử nghiệm" }] });

export function ImportAndIssueSandbox({ domain, onPreview, strips, registeredTemplates, stripsLoading, stripsError }: { domain: string; onPreview: (preview: IssuePreview) => void; strips: InvoiceStrip[]; registeredTemplates: RegisteredTemplate[]; stripsLoading: boolean; stripsError: string }) {
  const [invoices, setInvoices] = useState<IssueInvoice[]>(() => [makeInvoice(0)]);
  const [modes, setModes] = useState<VatMode[]>(["single"]);
  const [selected, setSelected] = useState(0);
  const [invoiceListFilter, setInvoiceListFilter] = useState<InvoiceListFilter>("all");
  const [updateCus, setUpdateCus] = useState(true);
  const [ikeyEmail, setIkeyEmail] = useState("");
  const [convert, setConvert] = useState(false);
  const { focusedXml, setFocusedXml, activeXml, makeFormPanelProps } = useXmlHighlight();
  const [explanation, setExplanation] = useState<XmlSelection | null>(null);
  const [rangeType, setRangeType] = useState("");
  const [showAllPatterns, setShowAllPatterns] = useState(false);
  const [selectedStripKey, setSelectedStripKey] = useState("");
  const [setupComplete, setSetupComplete] = useState(false);
  const [templateDetail, setTemplateDetail] = useState<RegisteredTemplate | null>(null);
  const [templateLoading, setTemplateLoading] = useState(false);
  const selectedStrip = strips.find(row => stripKey(row) === selectedStripKey);
  const visibleStrips = filterStripsByStatus(strips, showAllPatterns);
  const rangeCounts = stripRangeCounts(visibleStrips, "invoice");
  const filteredStrips = visibleStrips.filter(row => stripDocumentType(row) === "invoice" && String(row.specialInvoice ?? 0) === rangeType)
    .sort((a, b) => Number(stripIsInUse(b)) - Number(stripIsInUse(a)) || (stripYear(b.pattern) ?? 0) - (stripYear(a.pattern) ?? 0) || b.startDate.localeCompare(a.startDate));
  const registeredTemplate = registeredTemplates.find(item => selectedStrip?.registerID && item.id === selectedStrip.registerID)
    ?? registeredTemplates.find(item => String(item.InvPattern ?? "").toUpperCase() === String(selectedStrip?.pattern ?? "").toUpperCase());
  useEffect(() => {
    if (!selectedStrip) return;
    const nextMode = templateVatMode(registeredTemplate?.InvoiceView) ?? stripVatMode(selectedStrip) ?? "single";
    setInvoices(rows => rows.map(row => ({ ...applyInvoiceRange(row, String(selectedStrip.specialInvoice ?? 0)), pattern: selectedStrip.pattern, serial: selectedStrip.serial || "", issueInvNo: row.issueInvNo })));
    setModes(rows => rows.map(() => nextMode));
  }, [selectedStripKey]);
  useEffect(() => {
    if (!selectedStrip?.pattern) { setTemplateDetail(null); setTemplateLoading(false); return; }
    const controller = new AbortController();
    setTemplateDetail(null); setTemplateLoading(true);
    fetch(`/api/category/getregistertemp?pattern=${encodeURIComponent(selectedStrip.pattern)}`, { cache: "no-store", signal: controller.signal })
      .then(async response => { const data = await response.json(); if (!response.ok) throw new Error(data.message || "Không lấy được chi tiết mẫu."); return data.data ?? data.result ?? data; })
      .then((data: RegisteredTemplate) => { if (!controller.signal.aborted) setTemplateDetail(data); })
      .catch(() => {})
      .finally(() => { if (!controller.signal.aborted) setTemplateLoading(false); });
    return () => controller.abort();
  }, [selectedStrip?.pattern]);
  const current = invoices[selected];
  const mode = modes[selected] ?? "single";
  const body = useMemo(() => issueBody(invoices, modes, updateCus, ikeyEmail, convert), [invoices, modes, updateCus, ikeyEmail, convert]);
  const json = JSON.stringify(body, null, 2);
  useEffect(() => onPreview({ xml: body.XmlData, request: json, pattern: current.pattern, serial: current.serial, specialInvoice: current.specialInvoice, vatMode: mode, vatModes: modes }), [body, json, current.pattern, current.serial, current.specialInvoice, mode, modes, onPreview]);
  const issues = invoices.map((invoice, index) => {
    const rows = issueInvoiceIssues(invoice, modes[index] ?? "single");
    if (invoice.ikey.trim() && invoices.some((other, otherIndex) => otherIndex !== index && other.ikey.trim() === invoice.ikey.trim())) rows.push({ field: "ikey", message: "Ikey bị trùng với hóa đơn khác trong gói." });
    return rows;
  });
  const errorXmls = issues.flatMap((rows, index) => computeErrorXmls(rows, index));
  const changeInvoice = (next: IssueInvoice) => setInvoices(rows => rows.map((row, index) => index === selected ? next : row));
  const selectInvoice = (index: number) => { setSelected(index); setExplanation(null); setFocusedXml(null); };
  const allOptions = invoices.map((row, index) => ({ value: index, label: `Hóa đơn ${index + 1} · ${row.customer || row.buyer || "Chưa nhập khách hàng"}`, keywords: row.ikey, status: issues[index].length ? `${issues[index].length} lỗi cần sửa` : "Đủ dữ liệu", tone: issues[index].length ? "danger" as const : "success" as const }));
  const matchingOptions = allOptions.filter((_, index) => invoiceListFilter === "all" || (invoiceListFilter === "errors" ? issues[index].length > 0 : issues[index].length === 0));
  const invoiceListOptions = matchingOptions.some(option => option.value === selected) ? matchingOptions : [allOptions[selected], ...matchingOptions];
  const changeInvoiceListFilter = (filter: InvoiceListFilter) => {
    setInvoiceListFilter(filter);
    const matches = (index: number) => filter === "all" || (filter === "errors" ? issues[index].length > 0 : issues[index].length === 0);
    if (!matches(selected)) { const next = invoices.findIndex((_, index) => matches(index)); if (next >= 0) selectInvoice(next); }
  };
  const addInvoice = (copy = false) => {
    if (invoices.length >= MAX_INVOICES_PER_REQUEST) return;
    const next: IssueInvoice = { ...(copy ? structuredClone(current) : applyInvoiceRange(createEmptyInvoice(), current.specialInvoice)), issueInvNo: "", ikey: createInvoiceIkey(), fkey: "", taxAuthorityCode: "" };
    for (const key of SHARED_INVOICE_FIELDS) Reflect.set(next, key, current[key]);
    setInvoices(rows => [...rows, next]); setModes(rows => [...rows, mode]); selectInvoice(invoices.length);
  };
  const removeInvoice = () => {
    if (invoices.length === 1) return;
    setInvoices(rows => rows.filter((_, index) => index !== selected)); setModes(rows => rows.filter((_, index) => index !== selected)); selectInvoice(Math.max(0, selected - 1));
  };
  const handleXmlSelection = (next: XmlSelection) => {
    setSelected(next.invoiceIndex);
    setFocusedXml(next);
    setExplanation(next);
    requestAnimationFrame(() => focusXmlFormField(document.querySelector<HTMLElement>("#import-issue-editor"), next, { InvNo: "issue-field-InvNo", TaxAuthorityCode: "issue-field-TaxAuthorityCode" }));
  };
  const sample = JSON.stringify({ Status: 2, Message: "Ok", Data: { Pattern: body.Pattern ?? "<Pattern do server chọn>", Serial: body.Serial ?? "<Serial do server chọn>", KeyInvoiceNo: Object.fromEntries(invoices.map(row => [row.ikey, "<số được cấp>"])), Invoices: [{ InvoiceStatus: "Đã ký", No: "<số được cấp>", LinkView: "<đường dẫn xem>", TCTCheckStatus: "<trạng thái do server trả>" }] } }, null, 2);
  return <section className="import-issue-sandbox">
    <div className="builder-layout-v2 builder-split">
    <fieldset className="invoice-setup-panel" disabled={stripsLoading}>
      <InvoiceSetupWizard rangeType={rangeType} strips={filteredStrips} rangeCounts={rangeCounts} registeredTemplates={registeredTemplates} tenant={new URL(domain).hostname.replace(/\.softdreams\.vn$/, "")} showAllPatterns={showAllPatterns} onShowAllPatternsChange={next => { setShowAllPatterns(next); if (!next && selectedStrip && !stripIsInUse(selectedStrip)) { setSelectedStripKey(""); setSetupComplete(false); } }} selectedStripKey={selectedStripKey} selectedStrip={selectedStrip} registeredTemplate={registeredTemplate} templateDetail={templateDetail} loading={stripsLoading} templateLoading={templateLoading} error={stripsError} mode={mode} complete={setupComplete} onRangeTypeChange={next => { setRangeType(next); setSelectedStripKey(""); setSetupComplete(false); }} onStripChange={next => { setSelectedStripKey(next); setSetupComplete(false); }} onModeChange={next => { setModes(rows => rows.map(() => next)); setInvoices(rows => rows.map(row => ({ ...switchVatForm(row, next), issueInvNo: row.issueInvNo }))); setSetupComplete(false); }} onContinue={() => { if (!selectedStrip || !rangeType || stripFormIssue(selectedStrip)) return; setSetupComplete(true); requestAnimationFrame(() => document.getElementById("import-issue-editor")?.scrollIntoView({ behavior: "smooth", block: "start" })); }} />
    </fieldset>
    {setupComplete && <>
      <section id="import-issue-editor" className="form-panel" {...makeFormPanelProps(selected)}>
        <div className="card-heading"><div className="editor-actions">
          <button type="button" className="subtle-button" onClick={() => changeInvoice({ ...applyInvoiceRange({ ...structuredClone(initialInvoice), amountOverride: String(calculateInvoice(initialInvoice).amount), ...Object.fromEntries(SHARED_INVOICE_FIELDS.map(key => [key, current[key]])), ikey: createInvoiceIkey() }, current.specialInvoice), issueInvNo: "" })}><WandSparkles size={14} />Điền mẫu</button>
          <button type="button" className="subtle-button clear-button" onClick={() => { const next = applyInvoiceRange(createEmptyInvoice(), current.specialInvoice); for (const key of SHARED_INVOICE_FIELDS) Reflect.set(next, key, current[key]); changeInvoice({ ...next, issueInvNo: "" }); setExplanation(null); setFocusedXml(null); }}><Trash2 size={14} />Xóa hết</button>
        </div></div>
        <InvoiceBatchManager count={invoices.length} selected={selected} issueCounts={issues.map(rows => rows.length)} options={invoiceListOptions} filter={invoiceListFilter} onFilterChange={changeInvoiceListFilter} onSelect={selectInvoice} onAdd={addInvoice} onRemove={removeInvoice} />
        {/* <details className="invoice-batch-config"><summary>Tham số phát hành</summary>
        <p>Tạo, cấp số và ký phát hành ngay. Chỉ dùng cho công ty ký server, không bật chế độ duyệt hóa đơn.</p>
        <h3>Tham số request</h3><div className="form-grid">
          <label className="field"><span>IkeyEmail (tùy chọn)</span><input value={ikeyEmail} onChange={event => setIkeyEmail(event.target.value)} /></label>
        </div>
        <label className="import-inline-check"><input type="checkbox" checked={updateCus} onChange={event => setUpdateCus(event.target.checked)} />updateCus · Cập nhật khách hàng (mặc định bật)</label>
        <label className="import-inline-check"><input type="checkbox" checked={convert} onChange={event => setConvert(event.target.checked)} />Convert = 1 · Chuyển XmlData từ TCVN3 sang Unicode</label>
        <label id="issue-field-InvNo" className="field" data-xml-tag="InvNo" data-xml-scope="invoice" data-invalid={issues[selected].some(item => item.field === "issueInvNo") || undefined}><span>InvNo · Số hóa đơn chờ ký (tùy chọn)</span><input value={current.issueInvNo} onChange={event => changeInvoice({ ...current, issueInvNo: event.target.value })} /><small className="import-input-rule">Chỉ dùng cho dải chờ ký của công ty bật InsertToStrip; nếu không máy chủ trả 412.</small>{issues[selected].filter(item => item.field === "issueInvNo").map((item, index) => <small className="field-validation-message" key={index}>{item.message}</small>)}</label>
        {current.pattern.trim().toUpperCase()[4] === "M" && <label id="issue-field-TaxAuthorityCode" className="field" data-xml-tag="TaxAuthorityCode" data-xml-scope="invoice"><span>TaxAuthorityCode · Mã cơ quan thuế máy tính tiền</span><input value={current.taxAuthorityCode} onChange={event => changeInvoice({ ...current, taxAuthorityCode: event.target.value })} /></label>}
        </details> */}
        <ImportInvoiceForm key={selected} value={current} onChange={next => changeInvoice({ ...next, issueInvNo: current.issueInvNo })} mode={mode} issues={issues[selected]} warnings={issueWarnings([current], [mode]).filter(item => item.field !== "issueInvNo")} explanation={explanation?.invoiceIndex === selected ? explanation : null} onCloseExplanation={() => { setExplanation(null); setFocusedXml(null); }} />
      </section>
      <section className="right-column">
        <LiveInvoiceSend action="import-and-issue" domain={domain} payload={{ invoices, modes, updateCus, ikeyEmail, convert }} issueCount={issues.reduce((total, rows) => total + rows.length, 0)} label={`Gửi và phát hành ${invoices.length} hóa đơn`}>
        <InvoiceApiRequestPanel api="import-and-issue" domain={domain} body={{ ...body, XmlData: invoiceRequestView(body.XmlData, invoices, modes) }} sampleText={sample} invoiceCount={invoices.length} focusedXml={focusedXml} errorSelections={errorXmls} activeSelection={activeXml} onXmlSelection={handleXmlSelection} warning="API ký số và phát hành thật. Kiểm tra request trước khi gửi." ariaLabel="Tạo và phát hành hóa đơn" preview={<InvoiceLivePreview value={current} mode={mode} index={selected} template={templateDetail} loading={templateLoading} issuing />} sampleDetails={<p>Phản hồi minh họa, chưa gọi API. Máy chủ quyết định số hóa đơn, trạng thái và đường dẫn xem.</p>} />
        </LiveInvoiceSend>
      </section>
    </>}
    </div>
  </section>;
}
