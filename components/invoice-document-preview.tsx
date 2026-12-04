import { calculateInvoice, calculateProduct, type InvoiceInput } from "@/lib/softdreams/invoice";
import { toHtmlVatInvoice } from "@/lib/softdreams/html-invoice";
import { InvoiceGrossSummary } from "./invoice-gross-summary";

export function InvoiceDocumentPreview({ value, index, mode = "single", replacement = false, adjustment = false, issuing = false }: { value: InvoiceInput; index: number; mode?: "single" | "multi"; replacement?: boolean; adjustment?: boolean; issuing?: boolean }) {
  const normalized = toHtmlVatInvoice(value, mode);
  const totals = calculateInvoice(normalized);
  const money = (amount: number) => Number.isFinite(amount) ? new Intl.NumberFormat("vi-VN", { maximumFractionDigits: 6 }).format(amount) : "—";
  const vatLabel = (rate: number, other: string) => rate === -3 ? `KHÁC ${other || "?"}%` : rate < 0 ? ({ [-1]: "KCT", [-2]: "KKKNT", [-5]: "CTTC", [-6]: "KTPVDC", [-7]: "KTGTT" } as Record<number, string>)[rate] : `${rate}%`;
  return <article className="invoice-document-preview">
    <div className="document-draft">{issuing || replacement || adjustment ? "BẢN XEM TRƯỚC · MÁY CHỦ SẼ CẤP SỐ VÀ KÝ KHI GỌI THẬT" : "BẢN NHÁP · CHƯA KÝ SỐ · CHƯA CÓ SỐ HÓA ĐƠN"}</div>
    <h3>{adjustment ? "HÓA ĐƠN GTGT ĐIỀU CHỈNH" : replacement ? "HÓA ĐƠN GTGT THAY THẾ" : value.profile === "receipt" ? "BIÊN LAI" : value.pattern.startsWith("2") ? "HÓA ĐƠN BÁN HÀNG" : "HÓA ĐƠN GIÁ TRỊ GIA TĂNG"}</h3>
    {replacement && <p>Bản xem trước: máy chủ sẽ cấp số và ký khi gọi thật.</p>}
    <p>Hóa đơn {index + 1} · {mode === "multi" ? "Nhiều thuế suất" : "Một thuế suất"} · Ngày {value.date ? value.date.split("-").reverse().join("/") : "hiện tại do API xác định"}</p>
    <dl><dt>Ký hiệu</dt><dd>{value.pattern || "API tự chọn dải"} {value.serial}</dd><dt>Đơn vị mua</dt><dd>{value.customer || "—"}</dd><dt>Người mua</dt><dd>{value.buyer || "—"}</dd><dt>Mã số thuế</dt><dd>{value.tax || "—"}</dd><dt>Địa chỉ</dt><dd>{value.address || "—"}</dd><dt>Thanh toán</dt><dd>{value.payment || "—"}</dd></dl>
    <div className="invoice-document-table"><table><thead><tr><th>STT</th><th>Tên hàng hóa, dịch vụ</th><th>Trước thuế</th>{mode === "multi" && <th>Thuế suất</th>}<th>Tiền thuế</th><th>Thanh toán</th></tr></thead><tbody>{normalized.products.map((row, i) => { const amounts = calculateProduct(row, value.currency); const signed = (amount: number) => row.feature === "3" || (!row.feature && amounts.amount < 0) ? -Math.abs(amount) : amount; return <tr key={i}><td>{i + 1}</td><td>{row.name || "—"}</td><td>{money(signed(amounts.total))}</td>{mode === "multi" && <td>{vatLabel(row.vat, row.vatRateOther)}</td>}<td>{money(signed(amounts.vatAmount))}</td><td>{money(signed(amounts.amount))}</td></tr>; })}</tbody></table></div>
    <dl className="document-totals"><dt>Tổng trước thuế</dt><dd>{money(totals.total)}</dd><dt>Tiền thuế GTGT</dt><dd>{money(totals.vat)}</dd><dt>Tổng thanh toán ({value.currency})</dt><dd><strong>{money(totals.amount)}</strong></dd></dl>
    <InvoiceGrossSummary value={value} mode={mode} />
    <p><strong>Số tiền bằng chữ:</strong> {value.amountInWords || "—"}</p>
    <small>Minh họa từ dữ liệu nhập; bố cục hóa đơn thật phụ thuộc mẫu đăng ký trên Softdreams.</small>
  </article>;
}
