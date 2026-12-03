"use client";

import { useRef, useState } from "react";
import { Play } from "lucide-react";
import { ResponsePanel } from "./response-panel";

type Result = { status: number; statusText: string; duration: number; size: number; headers: Record<string, string>; body: string; ok: boolean };

export function LiveInvoiceSend({ action, payload, issueCount, label }: { action: "import-and-issue" | "replace-invoice" | "adjust-invoice"; payload: object; issueCount: number; label: string }) {
  const [result, setResult] = useState<Result | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const pending = useRef(false);
  const response = useRef<HTMLElement>(null);
  const scroll = () => requestAnimationFrame(() => response.current?.scrollIntoView({ behavior: "smooth", block: "start" }));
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
  return <section className="response-card live-signing-panel" ref={response}>
    <div className="response-top"><div className="card-title"><div><h2>Gửi request</h2><p>Authentication được tạo trên server từ cấu hình môi trường. Phản hồi bên dưới là kết quả thật từ API.</p></div></div></div>
    <div className="live-signing-controls"><button type="button" className="send-button" disabled={loading || issueCount > 0} onClick={send}><Play size={14} fill="currentColor" />{loading ? "Đang gửi…" : label}</button>{issueCount > 0 && <span role="status">Còn {issueCount} lỗi cần sửa trước khi gửi.</span>}</div>
    <div className="live-signing-response" aria-live="polite"><div className="live-signing-status">{result ? <><strong className={result.ok ? "success" : "failed"}>HTTP {result.status} · {result.ok ? "Thành công" : "API báo lỗi"}</strong><span>{result.duration} ms · {result.size} bytes</span></> : null}</div><ResponsePanel result={result} error={error} loading={loading} /></div>
  </section>;
}
