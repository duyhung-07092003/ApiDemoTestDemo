"use client";

import { useEffect, useMemo, useState } from "react";
import { Copy, Plus, Trash2 } from "lucide-react";
import { initialInvoice } from "@/lib/softdreams/invoice";
import { IMPORT_AND_ISSUE_PATH, issueBody, issueInvoiceIssues, issueWarnings, type IssueInvoice, type VatMode } from "@/lib/softdreams/import-and-issue";
import { switchVatForm } from "@/lib/softdreams/vat-form";
import { ImportInvoiceForm } from "./import-invoice-form";
import { InvoiceDocumentPreview } from "./invoice-document-preview";
import { HighlightedJson } from "./response-panel";
import { StyledSelect } from "./styled-select";

export type IssuePreview = { xml: string; request: string; pattern: string; serial: string; specialInvoice: string; vatMode: VatMode };
const makeInvoice = (index: number): IssueInvoice => ({ ...structuredClone(initialInvoice), ikey: `AUTO_ISSUE_${String(index + 1).padStart(4, "0")}`, issueInvNo: "", products: [{ ...structuredClone(initialInvoice.products[0]), name: "AUTO_Hàng hóa thử nghiệm" }] });

export function ImportAndIssueSandbox({ domain, onPreview }: { domain: string; onPreview: (preview: IssuePreview) => void }) {
  const [invoices, setInvoices] = useState<IssueInvoice[]>(() => [makeInvoice(0)]);
  const [modes, setModes] = useState<VatMode[]>(["single"]);
  const [selected, setSelected] = useState(0);
  const [updateCus, setUpdateCus] = useState(true);
  const [ikeyEmail, setIkeyEmail] = useState("");
  const [convert, setConvert] = useState(false);
  const [tab, setTab] = useState("request");
  const [command, setCommand] = useState<"powershell" | "curl">("powershell");
  const [copyStatus, setCopyStatus] = useState("");
  const current = invoices[selected];
  const mode = modes[selected] ?? "single";
  const body = useMemo(() => issueBody(invoices, modes, updateCus, ikeyEmail, convert), [invoices, modes, updateCus, ikeyEmail, convert]);
  const json = JSON.stringify(body, null, 2);
  useEffect(() => onPreview({ xml: body.XmlData, request: json, pattern: current.pattern, serial: current.serial, specialInvoice: current.specialInvoice, vatMode: mode }), [body, json, current.pattern, current.serial, current.specialInvoice, mode, onPreview]);
  const endpoint = domain.replace(/\/+$/, "") + IMPORT_AND_ISSUE_PATH;
  const request = `POST ${endpoint}\nContent-Type: application/json\nAuthentication: <signature>:<nonce>:<timestamp>:<username>:<mat-khau>:<taxCode>\n\n${json}`;
  const issues = invoices.map((invoice, index) => issueInvoiceIssues(invoice, modes[index] ?? "single"));
  const warnings = issueWarnings(invoices, modes);
  const encoded = typeof window === "undefined" ? "" : btoa(Array.from(new TextEncoder().encode(json), byte => String.fromCharCode(byte)).join(""));
  const powershell = `$timestamp = [DateTimeOffset]::UtcNow.ToUnixTimeSeconds().ToString()\n$nonce = [guid]::NewGuid().ToString('N')\n$md5 = [Security.Cryptography.MD5]::Create()\ntry { $signature = [Convert]::ToBase64String($md5.ComputeHash([Text.Encoding]::UTF8.GetBytes('POST' + $timestamp + $nonce))) } finally { $md5.Dispose() }\n$authentication = "$($signature):$($nonce):$($timestamp):<username>:<mat-khau>:<taxCode>"\n$body = [Text.Encoding]::UTF8.GetString([Convert]::FromBase64String('${encoded}'))\nInvoke-RestMethod -Method Post -Uri '${endpoint.replace(/'/g, "''")}' -ContentType 'application/json; charset=utf-8' -Headers @{ Authentication = $authentication } -Body ([Text.Encoding]::UTF8.GetBytes($body))`;
  const quote = (value: string) => "'" + value.replace(/'/g, "'\\''") + "'";
  const curl = `timestamp=$(date +%s)\nnonce=$(openssl rand -hex 16)\nsignature=$(printf '%s' "POST$timestamp$nonce" | openssl dgst -md5 -binary | openssl base64 -A)\ncurl --request POST ${quote(endpoint)} \\\n  --header 'Content-Type: application/json' \\\n  --header "Authentication: $signature:$nonce:$timestamp:<username>:<mat-khau>:<taxCode>" \\\n  --data-raw ${quote(json)}`;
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
  const changeStrip = (key: "pattern" | "serial", value: string) => setInvoices(rows => rows.map(row => ({ ...row, [key]: value })));
  const changeMode = (next: VatMode) => {
    setModes(rows => rows.map((value, index) => index === selected ? next : value));
    changeInvoice({ ...switchVatForm(current, next), issueInvNo: current.issueInvNo });
  };
  const sample = JSON.stringify({ Status: 2, Message: "Ok", Data: { Pattern: body.Pattern ?? "<Pattern do server chọn>", Serial: body.Serial ?? "<Serial do server chọn>", KeyInvoiceNo: Object.fromEntries(invoices.map(row => [row.ikey, "<số được cấp>"])), Invoices: [{ InvoiceStatus: "Đã ký", No: "<số được cấp>", LinkView: "<đường dẫn xem>", TCTCheckStatus: "<trạng thái do server trả>" }] } }, null, 2);
  return <section className="replacement-sandbox">
    <header className="replacement-heading"><h1>API importAndIssueInvoice — Tạo và phát hành hóa đơn (ký server)</h1><p>Tạo hóa đơn từ XML rồi cấp số, ký số và phát hành ngay trong một lần gọi. Không hoàn tác. Chỉ dùng cho công ty ký server, không bật chế độ duyệt hóa đơn.</p><code>POST {endpoint}</code></header>
    <div className="builder-layout-v2 builder-split">
      <section className="form-panel">
        <h3>Tham số request</h3><div className="form-grid">
          <label className="field"><span>Pattern · Dải hóa đơn (tùy chọn)</span><input value={current.pattern} onChange={event => changeStrip("pattern", event.target.value)} /><small className="import-input-rule">Để trống, server chọn dải phù hợp. Pattern/Serial dùng chung cho cả gói.</small></label>
          <label className="field"><span>Serial · Ký hiệu (tùy chọn)</span><input value={current.serial} onChange={event => changeStrip("serial", event.target.value)} /></label>
          <label className="field"><span>IkeyEmail (tùy chọn)</span><input value={ikeyEmail} onChange={event => setIkeyEmail(event.target.value)} /></label>
          <label className="field"><span>Mẫu thuế</span><StyledSelect value={mode} onChange={value => changeMode(value as VatMode)} options={[{ value: "single", label: "Mẫu 1 thuế suất" }, { value: "multi", label: "Mẫu nhiều thuế suất" }]} /></label>
        </div>
        <label className="import-inline-check"><input type="checkbox" checked={updateCus} onChange={event => setUpdateCus(event.target.checked)} />updateCus · Cập nhật khách hàng (mặc định bật)</label>
        <label className="import-inline-check"><input type="checkbox" checked={convert} onChange={event => setConvert(event.target.checked)} />Convert = 1 · Chuyển XmlData từ TCVN3 sang Unicode</label>
        <h3>Hóa đơn trong gói</h3><div className="invoice-batch-tabs">{invoices.map((row, index) => <button key={index} type="button" className="subtle-button" aria-pressed={selected === index} onClick={() => setSelected(index)}>Hóa đơn {index + 1}{issues[index].length ? ` · ${issues[index].length} lỗi` : ""}</button>)}<button type="button" className="subtle-button" disabled={invoices.length >= 5000} onClick={() => { setInvoices(rows => [...rows, { ...makeInvoice(rows.length), pattern: current.pattern, serial: current.serial }]); setModes(rows => [...rows, mode]); setSelected(invoices.length); }}><Plus size={14} />Thêm hóa đơn</button>{invoices.length > 1 && <button type="button" className="subtle-button" onClick={() => { setInvoices(rows => rows.filter((_, index) => index !== selected)); setModes(rows => rows.filter((_, index) => index !== selected)); setSelected(Math.max(0, selected - 1)); }}><Trash2 size={14} />Xóa</button>}</div>
        <label className="field" data-invalid={issues[selected].some(item => item.field === "issueInvNo") || undefined}><span>InvNo · Số hóa đơn chờ ký (tùy chọn)</span><input value={current.issueInvNo} onChange={event => changeInvoice({ ...current, issueInvNo: event.target.value })} /><small className="import-input-rule">Chỉ dùng cho dải chờ ký của công ty bật InsertToStrip; nếu không máy chủ trả 412.</small>{issues[selected].filter(item => item.field === "issueInvNo").map((item, index) => <small className="field-validation-message" key={index}>{item.message}</small>)}</label>
        {current.pattern.trim().toUpperCase()[4] === "M" && <label className="field"><span>TaxAuthorityCode · Mã cơ quan thuế máy tính tiền</span><input value={current.taxAuthorityCode} onChange={event => changeInvoice({ ...current, taxAuthorityCode: event.target.value })} /></label>}
        <ImportInvoiceForm value={current} onChange={next => changeInvoice({ ...next, issueInvNo: current.issueInvNo })} mode={mode} issues={issues[selected]} warnings={warnings.filter(item => item.field !== "issueInvNo")} explanation={null} onCloseExplanation={() => {}} />
      </section>
      <section className="right-column">
        <section className="response-card request-preview-card"><div className="replacement-warning" role="note">API ký số thật, không hoàn tác. Sandbox không gửi.</div><div className="result-tabs" role="tablist" aria-label="Tạo và phát hành hóa đơn">{[["request", "Request đầy đủ"], ["xml", "XmlData"], ["preview", "Hóa đơn xem trước"], ["sample", "Phản hồi mẫu"]].map(([id, label]) => <button key={id} type="button" role="tab" aria-selected={tab === id} onClick={() => setTab(id)}>{label}</button>)}<button type="button" className="copy-button" onClick={() => copy(tab === "xml" ? body.XmlData : tab === "sample" ? sample : request)}><Copy size={14} />Sao chép</button></div>{tab === "preview" ? <InvoiceDocumentPreview value={current} mode={mode} index={selected} issuing /> : <pre className="request-preview"><HighlightedJson text={tab === "xml" ? body.XmlData : tab === "sample" ? sample : request} /></pre>}{tab === "sample" && <p>Phản hồi minh họa, chưa gọi API. Máy chủ quyết định số hóa đơn, trạng thái và đường dẫn xem.</p>}</section>
        <section className="response-card replacement-notes"><h3>Kiểm tra request</h3>{issues.some(rows => rows.length) ? <ul>{issues.flatMap((rows, index) => rows.map((item, i) => <li key={`${index}-${i}`}><button type="button" className="replacement-issue" onClick={() => { setSelected(index); requestAnimationFrame(() => document.getElementById(`invoice-field-${encodeURIComponent(item.field)}`)?.scrollIntoView({ behavior: "smooth", block: "center" })); }}>Hóa đơn {index + 1}: {item.message}</button></li>))}</ul> : <p>Chưa phát hiện lỗi trong phần dữ liệu kiểm tra tại form.</p>}{warnings.length > 0 && <ul>{warnings.map((warning, index) => <li key={index}>{warning.message}</li>)}</ul>}<p>Chưa xác minh HSM, quyền, ApprovalMode, chứng thư, trạng thái Ikey, dải và ngày ký trên máy chủ.</p></section>
        <section className="response-card replacement-notes"><h3>Gửi thử lên test 7802</h3><button type="button" className="send-button" disabled>Gửi lên 7802</button><p>API tạo và phát hành ký số thật; hóa đơn đã phát hành không xóa được. Sandbox chỉ dựng request và lệnh để bạn dùng khi đã chuẩn bị dữ liệu thử.</p><StyledSelect value={command} onChange={next => setCommand(next as "powershell" | "curl")} options={[{ value: "powershell", label: "PowerShell" }, { value: "curl", label: "curl · Bash" }]} /><pre className="request-preview">{command === "powershell" ? powershell : curl}</pre><button type="button" className="subtle-button" onClick={() => copy(command === "powershell" ? powershell : curl)}>Sao chép lệnh gọi</button><p>Chỉ chạy trên công ty test có dải riêng. Ikey nên bắt đầu bằng AUTO_.</p><p role="status">{copyStatus}</p></section>
      </section>
    </div>
  </section>;
}
