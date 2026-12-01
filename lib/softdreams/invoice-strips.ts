// Contract: InvoiceStripController.GetStripsInfo / InvoiceStripDto.
export type InvoiceStrip = {
  pattern: string;
  serial: string | null;
  userNames: string | null;
  config: string | null;
  status: number;
  invoiceType: 0 | 1 | null;
  comId: number;
  publishID: number;
  registerID: number;
  quantity: number;
  currentUsed: number;
  currentNo: number;
  fromNo: number;
  toNo: number;
  startDate: string;
  specialInvoice: number;
  isCashRegisterInv: boolean | null;
  cashRegisterTaxAuthorityCode: string | null;
};

export type SetupDocumentType = "invoice" | "receipt" | "pit" | "outstock";

export const DOCUMENT_TYPES = [
  { value: "invoice", label: "Hóa đơn điện tử" },
  { value: "receipt", label: "Biên lai" },
  { value: "pit", label: "Chứng từ khấu trừ TNCN" },
  { value: "outstock", label: "Phiếu xuất kho" },
] as const;

export const SPECIAL_INVOICE_TYPES = [
  { value: "0", label: "Không thuộc nhóm hàng hóa đặc trưng" },
  { value: "1", label: "Mua bán xe" },
  { value: "2", label: "Dịch vụ vận chuyển" },
  { value: "3", label: "Vận chuyển trên nền tảng số TMĐT" },
  { value: "4", label: "Hàng hóa phải đăng ký quyền sử dụng / sở hữu" },
] as const;

export function stripDocumentType(strip: Pick<InvoiceStrip, "pattern">): SetupDocumentType {
  const pattern = strip.pattern.trim().toUpperCase();
  // SDS.Core/Utils.cs: CheckIsOutStockPattern, CheckIsEPit, CheckIsReceipt.
  if (/^(03XKNB|04HGDL|6)/.test(pattern)) return "outstock";
  if (/^(CTT56|03\/TNCN)/.test(pattern)) return "pit";
  if (/^(C45-BB|C06-BB|EBL|BLP|CTT50)/.test(pattern)) return "receipt";
  return "invoice";
}

export function stripYear(pattern: string): number | null {
  const match = pattern.trim().match(/^[1-7][CK](\d{2})[A-Z]{3}$/i);
  return match ? 2000 + Number(match[1]) : null;
}

export function stripIsInUse(strip: Pick<InvoiceStrip, "status">) {
  return strip.status === 2;
}

export function filterStripsByStatus(strips: InvoiceStrip[], showAll = false) {
  return strips.filter((strip) => showAll || stripIsInUse(strip));
}

export function stripStatusLabel(status: number) {
  return ({ 0: "Mới tạo / đã gửi", 1: "Chưa sử dụng", 2: "Đang sử dụng", 3: "Hết số hoặc đã hủy / ngừng sử dụng" } as Record<number, string>)[status] ?? `Trạng thái ${status}`;
}

export function stripKey(strip: InvoiceStrip) {
  // registerID identifies a template, not an individual strip.
  return JSON.stringify([strip.pattern, strip.serial ?? "", strip.publishID, strip.registerID, strip.fromNo, strip.toNo, strip.startDate]);
}

export function stripVatMode(strip: Pick<InvoiceStrip, "invoiceType">): "single" | "multi" | null {
  return strip.invoiceType === 0 ? "single" : strip.invoiceType === 1 ? "multi" : null;
}

export function templateVatMode(view?: string | null): "single" | "multi" | null {
  if (/^SingleVAT78/i.test(view ?? "")) return "single";
  if (/^MultiVAT(?:Basic|Full)78/i.test(view ?? "")) return "multi";
  return null;
}

export function stripFormIssue(strip: InvoiceStrip): string | null {
  if (stripDocumentType(strip) !== "invoice") return "Dải này cần biểu mẫu riêng cho biên lai, chứng từ TNCN hoặc phiếu xuất kho. Form nhập hiện tại chỉ hỗ trợ hóa đơn TT78.";
  if (!strip.pattern.trim().startsWith("1")) return "Form hiện tại dành cho hóa đơn GTGT TT78 có Pattern bắt đầu bằng 1. Dải này cần biểu mẫu phù hợp với loại hóa đơn.";
  if (strip.specialInvoice === 4) return "Dải hàng hóa phải đăng ký quyền sử dụng / sở hữu đã được nhận diện. Cần bổ sung cấu trúc Extra của nhóm 4 trước khi mở form nhập.";
  if (![0, 1, 2, 3].includes(strip.specialInvoice)) return "Form chưa hỗ trợ nhóm hàng hóa đặc trưng của dải này.";
  return null;
}

export function stripRangeCounts(strips: InvoiceStrip[], documentType: SetupDocumentType | "") {
  return strips.reduce<Record<string, number>>((counts, strip) => {
    if (stripDocumentType(strip) === documentType) {
      const type = String(strip.specialInvoice);
      counts[type] = (counts[type] ?? 0) + 1;
    }
    return counts;
  }, {});
}
