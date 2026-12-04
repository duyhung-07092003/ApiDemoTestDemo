"use client";

import { useEffect, useRef, useState } from "react";
import { X } from "lucide-react";
import type { RegisteredTemplate } from "@/lib/softdreams/invoice-strips";

export function InvoiceTemplatePreview({ template, pattern, onClose, embedded = false }: {
  template: RegisteredTemplate; pattern: string; onClose: () => void; embedded?: boolean;
}) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [html, setHtml] = useState("");
  const [error, setError] = useState("");
  useEffect(() => {
    const dialog = dialogRef.current;
    dialog?.showModal();
    return () => dialog?.close();
  }, []);
  useEffect(() => {
    let active = true;
    setHtml("");
    setError("");
    void (async () => {
      if (!template.XmlData || !template.XsltData) throw new Error("Chưa có dữ liệu xem trước của mẫu này.");
      const parser = new DOMParser();
      const xml = parser.parseFromString(template.XmlData, "application/xml");
      const stylesheet = parser.parseFromString(template.XsltData, "application/xml");
      if (xml.querySelector("parsererror") || stylesheet.querySelector("parsererror")) throw new Error("Dữ liệu XML hoặc mẫu in chưa hợp lệ.");
      const { Xslt, XmlParser } = await import("xslt-processor");
      const xmlParser = new XmlParser();
      // XPath node sets need an explicit numeric conversion with this renderer.
      const compatibleXslt = template.XsltData.replace(/format-number\(\s*([^,()]+),/g, "format-number(number($1),");
      const rendered = await new Xslt({ outputMethod: "html" }).xsltProcess(xmlParser.xmlParse(template.XmlData), xmlParser.xmlParse(compatibleXslt));
      if (!rendered.trim()) throw new Error("Không dựng được bản xem trước của mẫu này.");
      const output = parser.parseFromString(rendered, "text/html");
      const style = output.createElement("style");
      style.textContent = ["html{color-scheme:light}body{margin:0;padding:14px;background:#fff;zoom:.86}img{max-width:100%}", template.CssData, template.CssLogo, template.CssBackgr].filter(Boolean).join("\n");
      (output.querySelector("head") ?? output.documentElement).appendChild(style);
      if (active) setHtml("<!doctype html>\n" + output.documentElement.outerHTML);
    })().catch((caught) => { if (active) setError(caught instanceof Error ? caught.message : "Không mở được bản xem trước."); });
    return () => { active = false; };
  }, [template]);
  if (embedded) return <section className="invoice-live-template"><p>Bản nháp theo mẫu {pattern} · Chưa ký số, chưa có số hóa đơn</p>{error ? <p role="alert">{error}</p> : html ? <iframe sandbox="" title={`Hóa đơn đang nhập · ${pattern}`} srcDoc={html} /> : <p>Đang dựng hóa đơn xem trước…</p>}</section>;
  return <dialog ref={dialogRef} className="invoice-template-dialog" aria-labelledby="template-preview-title" onCancel={(event) => { event.preventDefault(); onClose(); }}>
    <header><div><h3 id="template-preview-title">Xem trước mẫu hóa đơn</h3><p>{pattern} · {template.TempName || template.TemplateName || "Mẫu đã đăng ký"}</p></div><button type="button" className="subtle-button" onClick={onClose} aria-label="Đóng xem trước"><X size={20} /></button></header>
    {error ? <p className="template-preview-error" role="status">{error}</p> : html ? <iframe sandbox="" title={`Mẫu hóa đơn ${pattern}`} srcDoc={html} /> : <p className="template-preview-loading" role="status">Đang dựng mẫu hóa đơn…</p>}
    <footer>Mẫu in và dữ liệu mẫu do API trả về, chưa tạo hóa đơn.</footer>
  </dialog>;
}
