"use client";

import { useEffect, useState } from "react";
import { ArrowRight, Check, Eye, FileText } from "lucide-react";
import { StyledSelect, type StyledSelectBadge } from "./styled-select";
import { InvoiceTemplatePreview } from "./invoice-template-preview";
import { SPECIAL_INVOICE_TYPES, stripIsInUse, stripStatusLabel, stripKey, stripVatMode, templateVatMode, stripFormIssue, type InvoiceStrip, type RegisteredTemplate } from "@/lib/softdreams/invoice-strips";

type Props = {
  rangeType: string; strips: InvoiceStrip[]; rangeCounts: Record<string, number>;
  registeredTemplates: RegisteredTemplate[]; tenant: string;
  showAllPatterns: boolean; onShowAllPatternsChange: (value: boolean) => void;
  selectedStripKey: string; selectedStrip?: InvoiceStrip;
  registeredTemplate?: RegisteredTemplate; templateDetail?: RegisteredTemplate | null;
  loading: boolean; templateLoading: boolean; error: string;
  mode: "single" | "multi"; complete: boolean;
  showVatMode?: boolean; showContinue?: boolean; continueLabel?: string;
  onRangeTypeChange: (value: string) => void; onStripChange: (value: string) => void;
  onModeChange: (value: "single" | "multi") => void; onContinue?: () => void;
};
const rangeLabels: Record<string, string> = {
  "0": "Dải thông thường", "1": "Dải đặc thù: mua bán xe", "2": "Dải đặc thù: dịch vụ vận chuyển",
  "3": "Dải đặc thù: vận chuyển trên nền tảng TMĐT", "4": "Dải đặc thù: hàng hóa phải đăng ký quyền sử dụng, quyền sở hữu",
};

export function InvoiceSetupWizard({ rangeType, strips, rangeCounts, registeredTemplates, tenant, showAllPatterns, onShowAllPatternsChange, selectedStripKey, selectedStrip, registeredTemplate, templateDetail, loading, templateLoading, error, mode, complete, showVatMode = true, showContinue = true, continueLabel, onRangeTypeChange, onStripChange, onModeChange, onContinue }: Props) {
  const [previewOpen, setPreviewOpen] = useState(false);
  useEffect(() => setPreviewOpen(false), [selectedStripKey]);
  const formIssue = selectedStrip ? stripFormIssue(selectedStrip) : null;
  const view = templateDetail?.InvoiceView ?? registeredTemplate?.InvoiceView;
  const viewMode = templateVatMode(view);
  const taxMode = selectedStrip ? stripVatMode(selectedStrip) : null;
  const recommendedMode = viewMode ?? taxMode;
  const printName = templateDetail?.TempName ?? registeredTemplate?.TemplateName ?? registeredTemplate?.Name;
  const totalRanges = Object.values(rangeCounts).reduce((sum, count) => sum + count, 0);
  const rangeOptions = SPECIAL_INVOICE_TYPES.map(({ value }) => ({ value,
    label: loading || error ? rangeLabels[value] : `${rangeLabels[value]} (${rangeCounts[value] ? `${rangeCounts[value]} dải` : "chưa có dải"})`,
  }));
  const templateFor = (strip: InvoiceStrip) => registeredTemplates.find((item) => strip.registerID && item.id === strip.registerID)
    ?? registeredTemplates.find((item) => item.InvPattern?.toUpperCase() === strip.pattern.toUpperCase());
  return <section className="invoice-onboarding" aria-label="Thiết lập trước khi nhập hóa đơn">
    <section className="invoice-onboarding-step">
      <span className="onboarding-step-number">2</span><div className="onboarding-step-body">
        <h3>Chọn loại dải hóa đơn <span>(cấu hình của dải, không gửi trong request)</span></h3>
        <StyledSelect value={rangeType} placeholder="Chọn loại dải hóa đơn…" onChange={onRangeTypeChange} options={rangeOptions} />
        <p className="onboarding-note">{!showVatMode ? "Chọn loại dải để xem các Pattern tương ứng; loại dải không được gửi trong request." : rangeType === "0" ? "Dải thông thường: không nhận hàng hóa đặc trưng (Feature = 5)." : rangeType ? "Các dòng hàng của dải đặc thù được đặt tính chất hàng hóa đặc trưng (Feature = 5)." : "Chọn loại dải để xem các mẫu số, ký hiệu tương ứng."}</p>
      </div>
    </section>
    <section className="invoice-onboarding-step">
      <span className="onboarding-step-number">3</span><div className="onboarding-step-body">
        <h3>Chọn dải hóa đơn <span>(mẫu số, ký hiệu hiện có của công ty <code>{tenant}</code>)</span></h3>
        <div className="onboarding-strip-select"><FileText size={20} aria-hidden="true" /><StyledSelect searchable popupClassName="styled-select-popup-ranges" value={selectedStripKey} placeholder={loading ? "Đang tải dải hóa đơn…" : "Chọn dải hóa đơn…"} disabled={!rangeType || loading || !strips.length} searchPlaceholder="Tìm theo mẫu số, tên mẫu hoặc giao diện…" onChange={onStripChange} options={strips.map((strip) => {
          const template = templateFor(strip);
          const name = template?.TemplateName ?? template?.Name;
          const invoiceView = template?.InvoiceView;
          const mode = templateVatMode(invoiceView) ?? stripVatMode(strip);
          const badges: StyledSelectBadge[] = [];
          if (mode) badges.push({ label: mode === "single" ? "1 thuế" : "Nhiều thuế", tone: "success" });
          badges.push({ label: stripStatusLabel(strip.status), tone: strip.status === 3 ? "danger" : undefined });
          if (strip.isCashRegisterInv === true) badges.push({ label: "Máy tính tiền" });
          const pattern = `${strip.pattern}${strip.serial?.trim() ? ` · ${strip.serial}` : ""}`;
          return { value: stripKey(strip), label: `${pattern}${name ? ` · ${name}` : ""}`, menuLabel: pattern, description: [name || "Chưa có tên mẫu", invoiceView ? `giao diện ${invoiceView}` : ""].filter(Boolean).join(" · "), badges, keywords: `${strip.pattern} ${strip.serial ?? ""} ${name ?? ""} ${invoiceView ?? ""}`, status: stripStatusLabel(strip.status), tone: stripIsInUse(strip) ? "success" as const : strip.status === 3 ? "danger" as const : undefined };
        })} /></div>
        <div className="onboarding-data-source"><p>Dữ liệu tải trực tiếp từ API khi mở trang ({loading ? "đang tải" : `${totalRanges} dải${showAllPatterns ? "" : " đang sử dụng"}`}).</p><label className="invoice-pattern-filter"><input type="checkbox" checked={showAllPatterns} onChange={(event) => onShowAllPatternsChange(event.target.checked)} /><span>Hiện toàn bộ Pattern</span></label></div>
        {error && <p className="onboarding-error" role="alert">{error}</p>}
        {rangeType && !loading && !error && !strips.length && <p className="onboarding-note" role="status">Chưa có dải phù hợp với loại dải này.</p>}
      </div>
    </section>
    {showVatMode && <section className="invoice-onboarding-step is-vat-mode">
      <span className="onboarding-step-number">4</span><div className="onboarding-step-body">
        <h3>Chọn mẫu hóa đơn</h3>
        <div className="onboarding-mode-options" role="group" aria-label="Chọn mẫu hóa đơn">
          {(["single", "multi"] as const).map((value) => <button type="button" key={value} className="onboarding-mode-option" aria-pressed={!!selectedStrip && mode === value} disabled={!selectedStrip || !!formIssue} onClick={() => onModeChange(value)}><span className="onboarding-radio">{selectedStrip && mode === value && <Check size={13} />}</span><span><strong>{value === "single" ? "Mẫu 1 thuế suất" : "Mẫu Nhiều thuế suất"}</strong><span>{value === "single" ? "Một mức thuế GTGT cho cả hóa đơn. Bảng hàng không có cột thuế suất từng dòng." : "Mỗi dòng hàng có thuế suất và tiền thuế riêng. Hóa đơn có thể có nhiều nhóm thuế."}</span>{selectedStrip && recommendedMode === value && <small className="onboarding-template-badge">Mẫu của dải này</small>}</span></button>)}
        </div>
        {selectedStrip && <div className="onboarding-template-info"><p>Dải <strong>{selectedStrip.pattern}</strong>{printName ? <> dùng mẫu in <strong>{printName}</strong></> : templateLoading ? " đang tải thông tin mẫu in" : " chưa có thông tin mẫu in"}{view ? <>; giao diện nhập trên web: <code>{view}</code>.</> : "."}</p><button type="button" className="subtle-button onboarding-preview-button" disabled={templateLoading || !templateDetail?.XmlData || !templateDetail?.XsltData} onClick={() => setPreviewOpen(true)}><Eye size={17} />{templateLoading ? "Đang tải mẫu hóa đơn…" : "Xem trước mẫu hóa đơn"}</button></div>}
        {/* {selectedStrip && viewMode && taxMode && viewMode !== taxMode && <p className="onboarding-note">Mẫu nhập trên web và phân loại của dải đang khác nhau. Sandbox ưu tiên gợi ý theo mẫu web.</p>} */}
        {selectedStrip && recommendedMode && recommendedMode !== mode && <p className="onboarding-note">Bạn đang chọn kiểu nhập khác mẫu của dải; kiểm tra bản xem trước trước khi gửi.</p>}
        {formIssue && <p className="onboarding-note" role="status">{formIssue}</p>}
      </div>
    </section>}
    {showContinue && <footer className="onboarding-continue"><button type="button" className="send-button" disabled={!rangeType || !selectedStrip || loading || !!formIssue} onClick={onContinue}>{continueLabel ?? (complete ? "Tiếp tục nhập hóa đơn" : "Tiếp tục: mở form nhập")}<ArrowRight size={17} /></button><p>{selectedStrip ? <>Đã chọn: <strong>{rangeLabels[rangeType]}</strong> · <strong>{selectedStrip.pattern}</strong>{showVatMode && <> · <strong>{mode === "single" ? "Mẫu 1 thuế suất" : "Mẫu Nhiều thuế suất"}</strong></>}.</> : showVatMode ? "Chọn loại dải, dải hóa đơn và mẫu thuế để tiếp tục." : "Chọn loại dải và Pattern để tiếp tục."}</p></footer>}
    {previewOpen && selectedStrip && templateDetail && <InvoiceTemplatePreview template={templateDetail} pattern={selectedStrip.pattern} onClose={() => setPreviewOpen(false)} />}
  </section>;
}
