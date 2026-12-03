"use client";

import { useEffect, useMemo, useState } from "react";
import { Copy, Plus, Trash2 } from "lucide-react";
import { initialInvoice } from "@/lib/softdreams/invoice";
import { IMPORT_AND_ISSUE_PATH, issueBody, issueInvoiceIssues, issueWarnings, type IssueInvoice, type VatMode } from "@/lib/softdreams/import-and-issue";
import { switchVatForm } from "@/lib/softdreams/vat-form";
import { applyInvoiceRange } from "@/lib/softdreams/invoice-range";
import { filterStripsByStatus, stripDocumentType, stripFormIssue, stripIsInUse, stripKey, stripRangeCounts, stripVatMode, stripYear, templateVatMode, type InvoiceStrip, type RegisteredTemplate } from "@/lib/softdreams/invoice-strips";
import { ImportInvoiceForm } from "./import-invoice-form";
import { InvoiceSetupWizard } from "./invoice-setup-wizard";
import { InvoiceDocumentPreview } from "./invoice-document-preview";
import { HighlightedJson } from "./response-panel";
import { HighlightedXml, findRawXmlHighlightRanges, findRawXmlValueRange, xmlSelectionFromClick, focusFormElement, focusXmlFormField } from "./request-xml-preview";
import type { XmlSelection } from "@/lib/softdreams/xml-selection";
import { LiveInvoiceSend } from "./live-invoice-send";

export type IssuePreview = { xml: string; request: string; pattern: string; serial: string; specialInvoice: string; vatMode: VatMode };
const makeInvoice = (index: number): IssueInvoice => ({ ...structuredClone(initialInvoice), ikey: `AUTO_ISSUE_${String(index + 1).padStart(4, "0")}`, issueInvNo: "", products: [{ ...structuredClone(initialInvoice.products[0]), name: "AUTO_Hàng hóa thử nghiệm" }] });

export function ImportAndIssueSandbox({ domain, onPreview, strips, registeredTemplates, stripsLoading, stripsError }: { domain: string; onPreview: (preview: IssuePreview) => void; strips: InvoiceStrip[]; registeredTemplates: RegisteredTemplate[]; stripsLoading: boolean; stripsError: string }) {
  const [invoices, setInvoices] = useState<IssueInvoice[]>(() => [makeInvoice(0)]);
  const [modes, setModes] = useState<VatMode[]>(["single"]);
  const [selected, setSelected] = useState(0);
  const [updateCus, setUpdateCus] = useState(true);
  const [ikeyEmail, setIkeyEmail] = useState("");
  const [convert, setConvert] = useState(false);
  const [tab, setTab] = useState("request");
  const [focusedXml, setFocusedXml] = useState<XmlSelection | null>(null);
  const [copyStatus, setCopyStatus] = useState("");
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
  useEffect(() => onPreview({ xml: body.XmlData, request: json, pattern: current.pattern, serial: current.serial, specialInvoice: current.specialInvoice, vatMode: mode }), [body, json, current.pattern, current.serial, current.specialInvoice, mode, onPreview]);
  const endpoint = domain.replace(/\/+$/, "") + IMPORT_AND_ISSUE_PATH;
  const request = `POST ${endpoint}\nContent-Type: application/json\nAuthentication: •••••••• (tự sinh trên server)\n\n${json}`;
  const issues = invoices.map((invoice, index) => issueInvoiceIssues(invoice, modes[index] ?? "single"));
  const warnings = issueWarnings(invoices, modes);
  const copy = async (value: string) => {
    try {
      if (navigator.clipboard && window.isSecureContext) await navigator.clipboard.writeText(value);
      else {
        const active = document.activeElement as HTMLElement | null;
        const buffer = document.createElement("textarea");
        buffer.value = value; buffer.readOnly = true; buffer.style.cssText = "position:fixed;opacity:0;left:0;top:0";
        document.body.appendChild(buffer);
        try { buffer.select(); if (!document.execCommand("copy")) throw new Error(); }
        finally { buffer.remove(); active?.focus({ preventScroll: true }); }
      }
      setCopyStatus("Đã sao chép");
    } catch { setCopyStatus("Không sao chép được; hãy chọn nội dung để sao chép thủ công."); }
  };
  const changeInvoice = (next: IssueInvoice) => setInvoices(rows => rows.map((row, index) => index === selected ? next : row));
  const focusIssue = (invoiceIndex: number, field: string) => {
    setSelected(invoiceIndex);
    requestAnimationFrame(() => {
      const id = field === "issueInvNo" ? "issue-field-InvNo" : `invoice-field-${encodeURIComponent(field)}`;
      focusFormElement(document.getElementById(id));
    });
  };
  const handleXmlClick = (target: EventTarget) => {
    const next = xmlSelectionFromClick(target, invoices.length);
    if (!next) return;
    setSelected(next.invoiceIndex);
    setFocusedXml(next);
    requestAnimationFrame(() => focusXmlFormField(document.querySelector<HTMLElement>("#import-issue-editor .form-panel"), next, { InvNo: "issue-field-InvNo", TaxAuthorityCode: "issue-field-TaxAuthorityCode" }));
  };
  const sample = JSON.stringify({ Status: 2, Message: "Ok", Data: { Pattern: body.Pattern ?? "<Pattern do server chọn>", Serial: body.Serial ?? "<Serial do server chọn>", KeyInvoiceNo: Object.fromEntries(invoices.map(row => [row.ikey, "<số được cấp>"])), Invoices: [{ InvoiceStatus: "Đã ký", No: "<số được cấp>", LinkView: "<đường dẫn xem>", TCTCheckStatus: "<trạng thái do server trả>" }] } }, null, 2);
  return <section className="replacement-sandbox">
    <header className="replacement-heading"><h1>API importAndIssueInvoice — Tạo và phát hành hóa đơn (ký server)</h1><p>Tạo hóa đơn từ XML rồi cấp số, ký số và phát hành ngay trong một lần gọi. Không hoàn tác. Chỉ dùng cho công ty ký server, không bật chế độ duyệt hóa đơn.</p><code>POST {endpoint}</code></header>
    <fieldset className="invoice-setup-panel" disabled={stripsLoading}>
      <InvoiceSetupWizard rangeType={rangeType} strips={filteredStrips} rangeCounts={rangeCounts} registeredTemplates={registeredTemplates} tenant={new URL(domain).hostname.replace(/\.softdreams\.vn$/, "")} showAllPatterns={showAllPatterns} onShowAllPatternsChange={next => { setShowAllPatterns(next); if (!next && selectedStrip && !stripIsInUse(selectedStrip)) { setSelectedStripKey(""); setSetupComplete(false); } }} selectedStripKey={selectedStripKey} selectedStrip={selectedStrip} registeredTemplate={registeredTemplate} templateDetail={templateDetail} loading={stripsLoading} templateLoading={templateLoading} error={stripsError} mode={mode} complete={setupComplete} onRangeTypeChange={next => { setRangeType(next); setSelectedStripKey(""); setSetupComplete(false); }} onStripChange={next => { setSelectedStripKey(next); setSetupComplete(false); }} onModeChange={next => { setModes(rows => rows.map(() => next)); setInvoices(rows => rows.map(row => ({ ...switchVatForm(row, next), issueInvNo: row.issueInvNo }))); setSetupComplete(false); }} onContinue={() => { if (!selectedStrip || !rangeType || stripFormIssue(selectedStrip)) return; setSetupComplete(true); requestAnimationFrame(() => document.getElementById("import-issue-editor")?.scrollIntoView({ behavior: "smooth", block: "start" })); }} />
    </fieldset>
    {setupComplete && <div id="import-issue-editor" className="builder-layout-v2 builder-split">
      <section className="form-panel">
        <h3>Tham số request</h3><div className="form-grid">
          <label className="field"><span>IkeyEmail (tùy chọn)</span><input value={ikeyEmail} onChange={event => setIkeyEmail(event.target.value)} /></label>
        </div>
        <label className="import-inline-check"><input type="checkbox" checked={updateCus} onChange={event => setUpdateCus(event.target.checked)} />updateCus · Cập nhật khách hàng (mặc định bật)</label>
        <label className="import-inline-check"><input type="checkbox" checked={convert} onChange={event => setConvert(event.target.checked)} />Convert = 1 · Chuyển XmlData từ TCVN3 sang Unicode</label>
        <h3>Hóa đơn trong gói</h3><div className="invoice-batch-tabs">{invoices.map((row, index) => <button key={index} type="button" className="subtle-button" aria-pressed={selected === index} onClick={() => setSelected(index)}>Hóa đơn {index + 1}{issues[index].length ? ` · ${issues[index].length} lỗi` : ""}</button>)}<button type="button" className="subtle-button" disabled={invoices.length >= 5000} onClick={() => { setInvoices(rows => [...rows, { ...makeInvoice(rows.length), pattern: current.pattern, serial: current.serial }]); setModes(rows => [...rows, mode]); setSelected(invoices.length); }}><Plus size={14} />Thêm hóa đơn</button>{invoices.length > 1 && <button type="button" className="subtle-button" onClick={() => { setInvoices(rows => rows.filter((_, index) => index !== selected)); setModes(rows => rows.filter((_, index) => index !== selected)); setSelected(Math.max(0, selected - 1)); }}><Trash2 size={14} />Xóa</button>}</div>
        <label id="issue-field-InvNo" className="field" data-invalid={issues[selected].some(item => item.field === "issueInvNo") || undefined}><span>InvNo · Số hóa đơn chờ ký (tùy chọn)</span><input value={current.issueInvNo} onChange={event => changeInvoice({ ...current, issueInvNo: event.target.value })} /><small className="import-input-rule">Chỉ dùng cho dải chờ ký của công ty bật InsertToStrip; nếu không máy chủ trả 412.</small>{issues[selected].filter(item => item.field === "issueInvNo").map((item, index) => <small className="field-validation-message" key={index}>{item.message}</small>)}</label>
        {current.pattern.trim().toUpperCase()[4] === "M" && <label id="issue-field-TaxAuthorityCode" className="field"><span>TaxAuthorityCode · Mã cơ quan thuế máy tính tiền</span><input value={current.taxAuthorityCode} onChange={event => changeInvoice({ ...current, taxAuthorityCode: event.target.value })} /></label>}
        <ImportInvoiceForm value={current} onChange={next => changeInvoice({ ...next, issueInvNo: current.issueInvNo })} mode={mode} issues={issues[selected]} warnings={warnings.filter(item => item.field !== "issueInvNo")} explanation={null} onCloseExplanation={() => {}} />
      </section>
      <section className="right-column">
        <section className="response-card request-preview-card" onClick={event => handleXmlClick(event.target)}>
          <div className="replacement-warning" role="note">API ký số và phát hành thật. Kiểm tra request trước khi gửi.</div>
          <div className="result-tabs" role="tablist" aria-label="Tạo và phát hành hóa đơn">{[["request", "Request đầy đủ"], ["xml", "XmlData"], ["preview", "Hóa đơn xem trước"], ["sample", "Phản hồi mẫu"]].map(([id, label]) => <button key={id} type="button" role="tab" aria-selected={tab === id} onClick={() => setTab(id)}>{label}</button>)}<button type="button" className="copy-button" onClick={() => copy(tab === "xml" ? body.XmlData : tab === "sample" ? sample : request)}><Copy size={14} />Sao chép</button></div>
          {tab === "preview" ? <InvoiceDocumentPreview value={current} mode={mode} index={selected} issuing /> : <pre className="request-preview">{tab === "xml" ? <HighlightedXml text={body.XmlData} selection={focusedXml} /> : <HighlightedJson text={tab === "sample" ? sample : request} highlightRanges={tab === "request" ? findRawXmlHighlightRanges(request, body.XmlData, focusedXml) : []} displayNewlinesRange={tab === "request" ? findRawXmlValueRange(request, body.XmlData) : undefined} />}</pre>}
          {(tab === "request" || tab === "xml") && <p className="request-xml-hint">Bấm vào thẻ XML để đến ô nhập tương ứng.</p>}
          {tab === "sample" && <p>Phản hồi minh họa, chưa gọi API. Máy chủ quyết định số hóa đơn, trạng thái và đường dẫn xem.</p>}
          {copyStatus && <p role="status" className="live-copy-status">{copyStatus}</p>}
        </section>
        <section className="response-card replacement-notes"><h3>Kiểm tra request</h3>{issues.some(rows => rows.length) ? <ul>{issues.flatMap((rows, index) => rows.map((item, i) => <li key={`${index}-${i}`}><button type="button" className="replacement-issue" onClick={() => focusIssue(index, item.field)}>Hóa đơn {index + 1}: {item.message}</button></li>))}</ul> : <p>Chưa phát hiện lỗi trong phần dữ liệu kiểm tra tại form.</p>}{warnings.length > 0 && <ul>{warnings.map((warning, index) => <li key={index}>{warning.message}</li>)}</ul>}<p>Chưa xác minh HSM, quyền, ApprovalMode, chứng thư, trạng thái Ikey, dải và ngày ký trên máy chủ.</p></section>
        <LiveInvoiceSend action="import-and-issue" payload={{ invoices, modes, updateCus, ikeyEmail, convert }} issueCount={issues.reduce((total, rows) => total + rows.length, 0)} label={`Gửi và phát hành ${invoices.length} hóa đơn`} />
      </section>
    </div>}
  </section>;
}
