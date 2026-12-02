"use client";

import { useEffect, useMemo, useState, type ReactNode } from "react";
import { Copy } from "lucide-react";
import { initialInvoice, type InvoiceInput } from "@/lib/softdreams/invoice";
import { buildReplacementBody, initialReplacement, replacementIssues, replacementWarnings, replacementSample, REPLACE_PATH, RELATED_INVOICE_TYPES, type ReplacementOptions } from "@/lib/softdreams/replacement-invoice";
import { switchVatForm } from "@/lib/softdreams/vat-form";
import { SPECIAL_INVOICE_TYPES } from "@/lib/softdreams/invoice-strips";
import { applyInvoiceRange } from "@/lib/softdreams/invoice-range";
import { ImportInvoiceForm } from "./import-invoice-form";
import { InvoiceDocumentPreview } from "./invoice-document-preview";
import { HighlightedJson } from "./response-panel";
import { StyledSelect } from "./styled-select";
import { DateInput } from "./date-input";

const fieldId = (field: string) => `replacement-field-${encodeURIComponent(field)}`;
export type ReplacementPreview = { xml: string; request: string; originalDate: string; pattern: string; serial: string; specialInvoice: string; vatMode: "single" | "multi" };
export function ReplacementSandbox({ domain, onPreview }: { domain: string; onPreview: (preview: ReplacementPreview) => void }) {
  const [invoice, setInvoice] = useState<InvoiceInput>(() => ({ ...structuredClone(initialInvoice), ikey: "AUTO_REP_0001", products: [{ ...structuredClone(initialInvoice.products[0]), name: "AUTO_Hàng hóa thay thế" }] }));
  const [options, setOptions] = useState<ReplacementOptions>(() => structuredClone(initialReplacement));
  const [mode, setMode] = useState<"single" | "multi">("single");
  const [tab, setTab] = useState("request");
  const [copyStatus, setCopyStatus] = useState("");
  const [command, setCommand] = useState<"powershell" | "curl">("powershell");
  const update = <K extends keyof ReplacementOptions>(key: K, value: ReplacementOptions[K]) => setOptions(previous => ({ ...previous, [key]: value }));
  const body = useMemo(() => buildReplacementBody(invoice, mode, options), [invoice, mode, options]);
  useEffect(() => onPreview({ xml: body.XmlData, request: JSON.stringify(body, null, 2), originalDate: options.external ? options.related.date : options.originalDate, pattern: invoice.pattern, serial: invoice.serial, specialInvoice: invoice.specialInvoice, vatMode: mode }), [body, options.external, options.related.date, options.originalDate, invoice.pattern, invoice.serial, invoice.specialInvoice, mode, onPreview]);
  const issues = useMemo(() => replacementIssues(invoice, mode, options), [invoice, mode, options]);
  const warnings = useMemo(() => replacementWarnings(invoice, mode, options), [invoice, mode, options]);
  const endpoint = domain.replace(/\/+$/, "") + REPLACE_PATH;
  const request = `POST ${endpoint}\nContent-Type: application/json\nAuthentication: <signature>:<nonce>:<timestamp>:<username>:<mat-khau>:<taxCode>\n\n${JSON.stringify(body, null, 2)}`;
  const json = JSON.stringify(body, null, 2);
  const encoded = typeof window !== "undefined" ? btoa(Array.from(new TextEncoder().encode(json), byte => String.fromCharCode(byte)).join("")) : "";
  const powershell = `$timestamp = [DateTimeOffset]::UtcNow.ToUnixTimeSeconds().ToString()\n$nonce = [guid]::NewGuid().ToString('N')\n$md5 = [Security.Cryptography.MD5]::Create()\ntry { $signature = [Convert]::ToBase64String($md5.ComputeHash([Text.Encoding]::UTF8.GetBytes('POST' + $timestamp + $nonce))) } finally { $md5.Dispose() }\n$authentication = "$($signature):$($nonce):$($timestamp):<username>:<mat-khau>:<taxCode>"\n$body = [Text.Encoding]::UTF8.GetString([Convert]::FromBase64String('${encoded}'))\nInvoke-RestMethod -Method Post -Uri '${endpoint.replace(/'/g, "''")}' -ContentType 'application/json; charset=utf-8' -Headers @{ Authentication = $authentication } -Body ([Text.Encoding]::UTF8.GetBytes($body))`;
  const shellQuote = (text: string) => "'" + text.replace(/'/g, "'\\''") + "'";
  const curl = `timestamp=$(date +%s)\nnonce=$(openssl rand -hex 16)\nsignature=$(printf '%s' "POST$timestamp$nonce" | openssl dgst -md5 -binary | openssl base64 -A)\ncurl --request POST ${shellQuote(endpoint)} \\\n  --header 'Content-Type: application/json' \\\n  --header "Authentication: $signature:$nonce:$timestamp:<username>:<mat-khau>:<taxCode>" \\\n  --data-raw ${shellQuote(json)}`;
  const copy = async (text: string) => {
    try {
      if (navigator.clipboard && window.isSecureContext) await navigator.clipboard.writeText(text);
      else {
        const active = document.activeElement as HTMLElement | null;
        const buffer = document.createElement("textarea"); buffer.value = text; buffer.readOnly = true;
        buffer.style.cssText = "position:fixed;opacity:0;left:0;top:0";
        document.body.appendChild(buffer);
        try { buffer.select(); if (!document.execCommand("copy")) throw new Error("copy"); }
        finally { buffer.remove(); active?.focus({ preventScroll: true }); }
      }
      setCopyStatus("Đã sao chép");
    } catch { setCopyStatus("Không sao chép được; hãy chọn nội dung để sao chép thủ công."); }
  };
  const focusIssue = (field: string) => {
    const element = document.getElementById(fieldId(field)) ?? document.getElementById(`invoice-field-${encodeURIComponent(field)}`);
    if (!element) return;
    document.querySelectorAll("[data-issue-focused]").forEach(node => node.removeAttribute("data-issue-focused"));
    let details = element.closest("details"); while (details) { details.open = true; details = details.parentElement?.closest("details") ?? null; }
    element.setAttribute("data-issue-focused", "true"); element.scrollIntoView({ behavior: "smooth", block: "center" });
    element.querySelector<HTMLElement>("input, select, textarea, .styled-select-trigger, .date-picker-trigger")?.focus({ preventScroll: true });
  };
  const field = (key: string, label: string, control: ReactNode, hint?: string) => <label key={key} id={fieldId(key)} className="field" data-invalid={issues.some(issue => issue.field === key) || undefined}><span>{label}</span>{control}{hint && <small className="import-input-rule">{hint}</small>}{issues.filter(issue => issue.field === key).map((issue, i) => <small className="field-validation-message" key={i}>{issue.message}</small>)}</label>;
  const input = (key: "originalIkey" | "reasonCode" | "note" | "invNo" | "attachment") => <input value={options[key]} onChange={event => update(key, event.target.value)} />;
  const relatedField = (key: keyof ReplacementOptions["related"], label: string) => field(`related.${key}`, label, key === "date" ? <DateInput value={options.related.date} onChange={event => update("related", { ...options.related, date: event.target.value })} /> : <input value={options.related[key]} onChange={event => update("related", { ...options.related, [key]: event.target.value })} />);
  return <section className="replacement-sandbox">
    <header className="replacement-heading"><h1>API replaceInvoice — Thay thế hóa đơn và phát hành (ký server)</h1><p>Lập hóa đơn mới thay cho hóa đơn đã phát hành bị sai, rồi cấp số, ký số và phát hành ngay. Không hoàn tác. Chỉ dùng cho công ty ký server, không bật chế độ duyệt hóa đơn. Mỗi lần chỉ làm một hóa đơn.</p><code>POST {endpoint}</code></header>
    <div className="builder-layout-v2 builder-split">
      <section className="form-panel">
        <h3>Hóa đơn gốc</h3>
        <label className="import-inline-check"><input type="checkbox" checked={options.external} onChange={event => update("external", event.target.checked)} />Hóa đơn gốc ngoài hệ thống · RelatedInvoice</label>
        <div className="form-grid">
          {options.external ? <>{relatedField("pattern", "Pattern gốc · Mẫu số")}{relatedField("serial", "Serial gốc · Ký hiệu")}{relatedField("no", "No · Số hóa đơn gốc")}{relatedField("date", "ArisingDate · Ngày hóa đơn gốc")}{field("related.type", "RelatedType · Loại hóa đơn gốc", <StyledSelect value={options.related.type} onChange={type => update("related", { ...options.related, type })} options={RELATED_INVOICE_TYPES} />)}</> : <>{field("originalIkey", "Ikey · Khóa hóa đơn gốc", input("originalIkey"), "Khác Ikey của hóa đơn mới ở form bên dưới.")}{field("originalDate", "OrigDate · Ngày hóa đơn gốc (đối chiếu thuế 8%)", <DateInput value={options.originalDate} onChange={event => update("originalDate", event.target.value)} />, "Chỉ phục vụ kiểm tra tại form, không gửi trong request.")}</>}
        </div>
        <h3>Tham số request</h3><div className="form-grid">
          {field("pattern", "Pattern · Dải hóa đơn mới (tùy chọn)", <input value={invoice.pattern} onChange={event => setInvoice({ ...invoice, pattern: event.target.value })} />)}
          {field("serial", "Serial · Ký hiệu mới (tùy chọn)", <input value={invoice.serial} onChange={event => setInvoice({ ...invoice, serial: event.target.value })} />)}
          {field("reasonCode", "AdjustReplaceReasonCode · Mã lý do", input("reasonCode"), "Mã đã xác nhận trong tài liệu: 4, 13, 14. Có thể bỏ trống theo cấu hình server.")}
          {field("note", "ProcessInvNote · Diễn giải thay thế", input("note"))}
          {field("invNo", "InvNo · Số hóa đơn chờ ký (tùy chọn)", input("invNo"), "Chỉ dùng cho dải chờ ký của công ty bật InsertToStrip; không thì máy chủ trả 412.")}
          {field("attachment", "Attachment · Tệp đính kèm biên bản", input("attachment"), "Truyền vào bước phát hành; định dạng do máy chủ quy định.")}
          {field("mode", "Mẫu thuế", <StyledSelect value={mode} onChange={next => { const taxMode = next as "single" | "multi"; setMode(taxMode); setInvoice(switchVatForm(invoice, taxMode)); }} options={[{ value: "single", label: "Mẫu 1 thuế suất" }, { value: "multi", label: "Mẫu nhiều thuế suất" }]} />)}
          {field("specialInvoice", "Nhóm hàng hóa của dải mới", <StyledSelect value={invoice.specialInvoice} onChange={type => setInvoice(applyInvoiceRange(invoice, type))} options={SPECIAL_INVOICE_TYPES.filter(item => item.value !== "4")} />, "Phải khớp cấu hình dải trên server; không gửi specialInvoice trong request.")}
        </div>
        <label className="import-inline-check"><input type="checkbox" checked={options.createDocument} onChange={event => setOptions({ ...options, createDocument: event.target.checked, deleteIkey: event.target.checked && options.deleteIkey })} />CreateDocument · Tạo và phát hành biên bản</label>
        {options.createDocument && <label className="import-inline-check"><input type="checkbox" checked={options.deleteIkey} onChange={event => update("deleteIkey", event.target.checked)} />DeleteIkey · Xóa Ikey của hóa đơn gốc</label>}
        <ImportInvoiceForm value={invoice} onChange={setInvoice} mode={mode} issues={issues} warnings={warnings} rootTag="ReplaceInv" explanation={null} onCloseExplanation={() => {}} />
      </section>
      <section className="right-column">
        <section className="response-card request-preview-card">
          <div className="replacement-warning" role="note">API ký số thật, không hoàn tác. Sandbox không gửi.</div>
          <div className="result-tabs" role="tablist" aria-label="Thay thế hóa đơn">{[["request", "Request đầy đủ"], ["xml", "XmlData"], ["preview", "Hóa đơn xem trước"], ["sample", "Phản hồi mẫu"]].map(([id, label]) => <button type="button" role="tab" key={id} aria-selected={tab === id} onClick={() => setTab(id)}>{label}</button>)}<button type="button" className="copy-button" onClick={() => copy(tab === "xml" ? body.XmlData : tab === "sample" ? JSON.stringify(replacementSample(invoice, options), null, 2) : request)}><Copy size={14} />Sao chép</button></div>
          {tab === "preview" ? <InvoiceDocumentPreview value={invoice} mode={mode} index={0} replacement /> : <pre className="request-preview"><HighlightedJson text={tab === "xml" ? body.XmlData : tab === "sample" ? JSON.stringify(replacementSample(invoice, options), null, 2) : request} /></pre>}
          {tab === "sample" && <div className="replacement-notes"><p>Phản hồi tĩnh minh họa, chưa gửi API. KeyDocumentStatus dùng giá trị thật do server trả, chưa suy ý nghĩa số 0/1.</p><ul><li>400: thiếu Ikey/RelatedInvoice, thiếu HSM, mã lý do sai hoặc chứng thư lỗi.</li><li>403: ApprovalMode đang bật.</li><li>404: không tìm thấy hóa đơn gốc.</li><li>409: trạng thái gốc/CQT, Ikey mới hoặc quy tắc ngày không hợp lệ.</li><li>406: năm tạo lập khác năm trên Pattern.</li><li>412: gửi InvNo nhưng chưa bật InsertToStrip.</li><li>500: lỗi bất ngờ phía máy chủ.</li></ul></div>}
        </section>
        <section className="response-card replacement-notes"><h3>Kiểm tra request</h3><p>Hóa đơn gốc phải đã được ký và được cơ quan thuế chấp nhận thì mới thay thế được.</p>{issues.length ? <ul>{issues.map((issue, index) => <li key={index}><button type="button" className="replacement-issue" onClick={() => focusIssue(issue.field)}>{issue.message}</button></li>)}</ul> : <p>Chưa phát hiện lỗi trong phần dữ liệu kiểm tra tại form.</p>}{warnings.length > 0 && <ul>{warnings.map((warning, index) => <li key={index}>{warning.message}</li>)}</ul>}<p>Chưa xác minh quyền, HSM, ApprovalMode, chứng thư, dải, trạng thái gốc/CQT hoặc cấu hình ngày ký trên máy chủ.</p></section>
        <section className="response-card replacement-notes"><h3>Gửi thử lên test 7802</h3><button type="button" className="send-button" disabled>Gửi lên 7802</button><p>API thay thế và phát hành ký số thật, hóa đơn đã phát hành không xóa được; hóa đơn gốc đổi sang “bị thay thế” ngay. Sandbox không gửi API này, hãy dùng lệnh sao chép bên dưới.</p><StyledSelect value={command} onChange={next => setCommand(next as "powershell" | "curl")} options={[{ value: "powershell", label: "PowerShell" }, { value: "curl", label: "curl · Bash" }]} /><pre className="request-preview">{command === "powershell" ? powershell : curl}</pre><button type="button" className="subtle-button" onClick={() => copy(command === "powershell" ? powershell : curl)}>Sao chép lệnh gọi</button><p>Chỉ chạy lệnh này trên công ty test với hóa đơn gốc tạo riêng để thử; Ikey mới và tên hàng bắt đầu bằng AUTO_.</p><p role="status">{copyStatus}</p></section>
      </section>
    </div>
  </section>;
}
