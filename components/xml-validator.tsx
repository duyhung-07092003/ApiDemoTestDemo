"use client";

import { useEffect, useRef, useState } from "react";
import { Braces, Check, ClipboardCheck, Copy } from "lucide-react";
import {
  validateXmlData,
  type XmlOptions,
  type XmlReport,
} from "@/lib/softdreams/validate-xml";
import { DateInput } from "./date-input";

export function XmlValidator({
  currentXml,
  currentRequest,
  currentContext,
}: {
  currentXml: string;
  currentRequest?: string;
  currentContext: Pick<
    XmlOptions,
    | "api"
    | "profile"
    | "specialInvoice"
    | "pattern"
    | "serial"
    | "vatMode"
    | "vatModes"
    | "originalDate"
  >;
}) {
  const [source, setSource] = useState("");
  const [household, setHousehold] = useState(false);
  const [businessCustomer, setBusinessCustomer] = useState(false);
  const [originalDate, setOriginalDate] = useState(
    currentContext.originalDate ?? "",
  );
  const options: XmlOptions = {
    ...currentContext,
    household,
    businessCustomer,
    specialGoods: currentContext.specialInvoice === "1",
    originalDate,
  };
  const [report, setReport] = useState<XmlReport | null>(null);
  const [copied, setCopied] = useState(false);
  const [copyError, setCopyError] = useState("");
  const editor = useRef<HTMLTextAreaElement>(null);
  const errors =
    report?.issues.filter((issue) => issue.level === "error").length ?? 0;
  const warnings =
    report?.issues.filter((issue) => issue.level === "warning").length ?? 0;
  const change = (value: string) => {
    setSource(value);
    setReport(null);
    setCopyError("");
    setCopied(false);
  };
  const corrective =
    options.api === "replace-invoice" || options.api === "adjust-invoice";
  const correctiveRoot =
    options.api === "adjust-invoice" ? "AdjustInv" : "ReplaceInv";
  useEffect(() => {
    setSource("");
    setReport(null);
    setCopied(false);
  }, [currentContext.api]);
  useEffect(() => {
    setOriginalDate(currentContext.originalDate ?? "");
  }, [currentContext.api, currentContext.originalDate]);
  useEffect(() => {
    setReport(null);
  }, [
    currentContext.profile,
    currentContext.specialInvoice,
    currentContext.pattern,
    currentContext.serial,
    currentContext.vatMode,
    currentContext.vatModes,
    originalDate,
  ]);
  const loadForm = (request = false) => {
    change(request ? (currentRequest ?? currentXml) : currentXml);
    setOriginalDate(currentContext.originalDate ?? "");
  };
  return (
    <section
      className="response-card xml-validator"
      id="xml-validator"
      aria-labelledby="xml-validator-heading"
    >
      <h3 className="xml-validator-summary" id="xml-validator-heading">
        <span className="xml-validator-icon">
          <ClipboardCheck size={20} />
        </span>
        <span>
          Kiểm tra dữ liệu hóa đơn
          <small>
            {options.api === "invoice"
              ? "importInvoice"
              : options.api === "replace-invoice"
                ? "replaceInvoice"
                : options.api === "adjust-invoice"
                  ? "adjustInvoice"
                  : options.api === "import-and-issue"
                    ? "importAndIssueInvoice"
                    : options.api}{" "}
            ·{" "}
            {options.profile === "receipt"
              ? "Receipt"
              : options.vatMode === "multi"
                ? "TT78 nhiều thuế"
                : "TT78 một thuế"}{" "}
            · XML Validator
          </small>
        </span>
        <span className="xml-validator-badge">Kiểm tra tại máy</span>
      </h3>
      <div className="xml-validator-content">
        {corrective && (
          <div className="form-grid">
            <label className="field">
              <span>OrigDate · Ngày hóa đơn gốc (đối chiếu thuế 8%)</span>
              <DateInput
                value={originalDate}
                onChange={(event) => {
                  setOriginalDate(event.target.value);
                  setReport(null);
                  setCopied(false);
                }}
              />
              <small className="import-input-rule">
                Không gửi trong request. Dán RelatedInvoice thì ngày gốc trong
                JSON được ưu tiên.
              </small>
            </label>
          </div>
        )}
        {corrective && (
          <p className="xml-validator-note">
            {options.api === "adjust-invoice"
              ? "adjustInvoice"
              : "replaceInvoice"}{" "}
            dùng một gốc &lt;{correctiveRoot}&gt;, không có
            &lt;Invoices&gt;/&lt;Inv&gt;. JSON Ikey là khóa hóa đơn gốc; XML
            Ikey là khóa hóa đơn mới.{" "}
            {options.api === "adjust-invoice" &&
              "Type 2/3/4 tương ứng tăng/giảm/điều chỉnh thông tin. "}
            Dán toàn bộ request để kiểm cả Ikey/RelatedInvoice, cờ biên bản và
            Attachment. Đây chỉ là kiểm tra tại máy, không ký hay phát hành.
          </p>
        )}
        {options.api === "import-and-issue" && (
          <p className="xml-validator-note">
            importAndIssueInvoice dùng &lt;Invoices&gt; giống importInvoice
            nhưng ký và phát hành ngay. Kiểm tra thêm InvNo, giới hạn gói và
            updateCus khi dán toàn bộ request. Đây chỉ là kiểm tra tại máy,
            không ký hay phát hành.
          </p>
        )}
        <p className="xml-validator-note">
          Bộ kiểm tra dùng API, mẫu thuế và dải đang chọn ở form. Khi dán
          request JSON, Pattern/Serial trong request được ưu tiên để đối chiếu.
          Các điểm khác cách tích hợp nhưng API vẫn nhận sẽ được ghi là cảnh
          báo.
        </p>
        <p>
          Dán XML thuần hoặc cả request HTTP/JSON có trường XmlData để tìm thẻ
          thiếu, sai cấu trúc và chênh lệch số tiền. Chỉ kiểm tra trên trình
          duyệt.
        </p>
        <label htmlFor="xml-validation-source">
          XML hoặc request HTTP/JSON chứa XmlData
        </label>
        <textarea
          ref={editor}
          id="xml-validation-source"
          className="body-editor"
          spellCheck={false}
          value={source}
          onChange={(event) => change(event.target.value)}
          placeholder={
            corrective
              ? `<${correctiveRoot}>\n  <Ikey>AUTO_0001</Ikey>\n  ...\n</${correctiveRoot}>`
              : "<Invoices>\n  <Inv>\n    <Invoice>...</Invoice>\n  </Inv>\n</Invoices>"
          }
        />
        <div className="xml-validation-options">
          {(
            [
              ["household", "Bên bán HKD/CNKD"],
              ["businessCustomer", "Khách hàng doanh nghiệp"],
            ] as const
          ).map(([key, label]) => (
            <label key={key} data-checked={options[key]}>
              <input
                type="checkbox"
                checked={options[key]}
                onChange={(event) => {
                  if (key === "household") setHousehold(event.target.checked);
                  else setBusinessCustomer(event.target.checked);
                  setReport(null);
                  setCopied(false);
                }}
              />
              {label}
            </label>
          ))}
        </div>
        <div className="xml-validator-actions">
          <button
            type="button"
            className="send-button"
            onClick={() => {
              setReport(validateXmlData(source, options));
              setCopied(false);
            }}
          >
            <ClipboardCheck size={15} />
            Kiểm tra XML
          </button>
          <button
            type="button"
            className="subtle-button"
            onClick={() => loadForm()}
          >
            <Braces size={15} />
            Lấy XML từ form
          </button>
          {currentRequest && (
            <button
              type="button"
              className="subtle-button"
              onClick={() => loadForm(true)}
            >
              <Braces size={15} />
              Lấy toàn bộ request từ form
            </button>
          )}
          <button
            type="button"
            className="subtle-button"
            onClick={() => change("")}
          >
            Xóa
          </button>
        </div>
        <p className="xml-validator-note">
          Các trường bắt buộc có điều kiện được kiểm tra theo nghiệp vụ của API
          đang mở. Chưa kiểm tra Ikey đã tồn tại, tài khoản, ký hiệu hóa đơn,
          danh mục mã và các quy tắc riêng trên Softdreams.
        </p>
        {report && (
          <div className="xml-validation-report" aria-live="polite">
            {report.extractedFromRequest && (
              <p className="xml-request-extracted">
                {corrective
                  ? `Đã đọc XmlData, Pattern/Serial và thông tin hóa đơn gốc từ request ${options.api === "adjust-invoice" ? "điều chỉnh" : "thay thế"}.`
                  : "Đã đọc XmlData và Pattern/Serial từ request để kiểm tra."}{" "}
                Nội dung gốc được giữ lại trong ô nhập.
              </p>
            )}
            <div
              className={
                "xml-validation-status " +
                (errors ? "has-errors" : warnings ? "has-warnings" : "passed")
              }
            >
              <strong>
                {errors
                  ? corrective
                    ? `Cần sửa lỗi request/XML ${options.api === "adjust-invoice" ? "điều chỉnh" : "thay thế"}`
                    : "Cần sửa lỗi XML"
                  : warnings
                    ? "Cần đối chiếu cảnh báo"
                    : "Đạt các quy tắc đã kiểm tra"}
              </strong>
              <span>
                {report.invoices} hóa đơn · {errors} lỗi · {warnings} cảnh báo
              </span>
            </div>
            {!report.issues.length && (
              <p>
                Chưa phát hiện lỗi trong bộ quy tắc hiện tại. Kết quả này không
                thay thế việc kiểm tra nghiệp vụ của API.
              </p>
            )}
            <ol className="xml-issue-list">
              {report.issues.map((issue, index) => (
                <li key={index} className={"xml-issue " + issue.level}>
                  <span className="xml-issue-level">
                    {issue.level === "error" ? "Lỗi" : "Cảnh báo"}
                  </span>
                  <code>{issue.path}</code>
                  <strong>{issue.message}</strong>
                  <p>Cách xử lý: {issue.suggestion}</p>
                </li>
              ))}
            </ol>
            <button
              type="button"
              className="subtle-button"
              onClick={async () => {
                try {
                  await navigator.clipboard.writeText(
                    [
                      "Kiểm tra XML " +
                        options.api +
                        " / " +
                        options.profile +
                        ": " +
                        errors +
                        " lỗi, " +
                        warnings +
                        " cảnh báo",
                      ...report.issues.map(
                        (issue) =>
                          "[" +
                          issue.level +
                          "] " +
                          issue.path +
                          "\n" +
                          issue.message +
                          "\nCách xử lý: " +
                          issue.suggestion,
                      ),
                    ].join("\n\n"),
                  );
                  setCopied(true);
                  setCopyError("");
                } catch {
                  setCopyError(
                    "Không sao chép được. Bạn có thể chọn nội dung kết quả để sao chép thủ công.",
                  );
                }
              }}
            >
              {copied ? <Check size={14} /> : <Copy size={14} />}
              {copied ? "Đã sao chép" : "Copy kết quả"}
            </button>
            {copyError && <p role="status">{copyError}</p>}
          </div>
        )}
      </div>
    </section>
  );
}
