"use client";

import { createContext, useContext, useRef, useState, type ReactNode } from "react";
import { Play } from "lucide-react";
import { ResponsePanel } from "./response-panel";
import { softdreamsApiUrl } from "@/lib/softdreams/request-preview";
import { cancelInvoiceOutcome } from "@/lib/softdreams/cancel-invoice";

type Result = { status: number; statusText: string; duration: number; size: number; headers: Record<string, string>; body: string; ok: boolean };
type SendAction = { send: () => void; loading: boolean; issueCount: number; label: string; url: string };
const SendActionContext = createContext<SendAction | null>(null);

export function LiveInvoiceSendAction() {
  const action = useContext(SendActionContext);
  if (!action) return null;
  return <div className="request-send-action" onClick={event => event.stopPropagation()}>
    {action.issueCount > 0 && <span role="status" className="live-send-issues">Còn {action.issueCount} lỗi cần sửa trước khi gửi.</span>}
    <button type="button" title={action.url} aria-label={action.label} className={`send-button${action.loading ? " is-loading" : ""}`} disabled={action.loading || action.issueCount > 0} onClick={action.send}><Play size={14} fill="currentColor" />{action.loading ? "Đang gửi…" : "Gửi"}</button>
  </div>;
}

export function LiveInvoiceSend({ action, domain, payload, issueCount, label, children }: { action: "invoice" | "import-and-issue" | "replace-invoice" | "adjust-invoice" | "cancel-invoice"; domain: string; payload: object; issueCount: number; label: string; children: ReactNode }) {
  const [result, setResult] = useState<Result | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const pending = useRef(false);
  const response = useRef<HTMLElement>(null);
  const cancelOutcome = action === "cancel-invoice" && result?.ok ? cancelInvoiceOutcome(result.body) : null;
  const scroll = () => requestAnimationFrame(() => response.current?.scrollIntoView({ behavior: "smooth", block: "nearest" }));
  async function send() {
    if (pending.current || issueCount) return;
    pending.current = true;
    setLoading(true);
    setError("");
    setResult(null);
    scroll();
    try {
      const reply = await fetch("/api/invoice-actions", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action, ...payload }), signal: AbortSignal.timeout(35000) });
      const data = await reply.json();
      if (!reply.ok) throw new Error(data.message || "Không thể gửi request.");
      setResult(data);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Không thể gửi request.");
    } finally {
      pending.current = false;
      setLoading(false);
      scroll();
    }
  }
  return <SendActionContext.Provider value={{ send, loading, issueCount, label, url: softdreamsApiUrl(domain, action) }}>
    {children}
    <section className="response-card live-signing-panel" ref={response}>
      <div className="response-top"><div className="card-title"><div><h2>Response</h2><p>Phản hồi thật từ API sẽ hiển thị bên dưới.</p></div></div></div>
      {cancelOutcome && <div className={`cancel-outcome ${cancelOutcome}`} role="status">{cancelOutcome === "cancelled" ? "Hủy thẳng: hóa đơn gốc đã được hủy; response không có Data." : cancelOutcome === "replaced" ? "Tự chuyển thành thay thế: hóa đơn gốc bị thay thế. Xem Ikey và số hóa đơn mới trong Data.KeyInvoiceNo." : "API trả thành công; kiểm tra nội dung response để xác định kết quả xử lý."}</div>}
      <div className="live-signing-response" aria-live="polite"><div className="live-signing-status">{result ? <><strong className={result.ok ? "success" : "failed"}>HTTP {result.status} · {result.ok ? "Thành công" : "API báo lỗi"}</strong><span>{result.duration} ms · {result.size} bytes</span></> : null}</div><ResponsePanel result={result} error={error} loading={loading} /></div>
    </section>
  </SendActionContext.Provider>;
}
