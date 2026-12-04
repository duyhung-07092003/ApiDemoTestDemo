import type { InvoiceInput } from "@/lib/softdreams/invoice";
import { toHtmlVatInvoice } from "@/lib/softdreams/html-invoice";
import { GROSS_XML_TAGS } from "@/lib/softdreams/invoice-gross";
import { multiVatGrossGroups } from "@/lib/softdreams/multi-vat";

export function InvoiceGrossSummary({ value, mode }: { value: InvoiceInput; mode: "single" | "multi" }) {
  const groups = multiVatGrossGroups(toHtmlVatInvoice(value, mode), mode).filter(group => group.active);
  const money = (amount: number) => Number.isFinite(amount)
    ? new Intl.NumberFormat("vi-VN", { maximumFractionDigits: 6 }).format(amount)
    : "—";

  return <section className="gross-preview gross-summary" aria-label="Bộ Gross theo thuế suất đã chọn">
    {/* <h4>Bộ Gross theo thuế suất</h4>
    <p>{mode === "single" ? "Hiển thị bộ Gross của VATRate cấp hóa đơn, lấy số tiền từ tổng hóa đơn." : "Hiển thị các bộ Gross theo VATRate của từng dòng; các dòng cùng thuế suất được cộng chung."}</p>
    {groups.map(group => <article className="gross-summary-group" key={group.rate}>
      <h5>{group.label}{group.rate === -3 && group.otherRates.length > 0 ? ` (${group.otherRates.join("%, ")}%)` : ""}</h5>
      <dl>
        {GROSS_XML_TAGS[group.rate].map((tag, index) => <div key={tag} data-xml-tag={tag} data-xml-scope="invoice">
          <dt><code>{tag}</code></dt>
          <dd><output tabIndex={0} aria-label={tag}>{money([group.total, group.vat, group.amount][index])} {value.currency}</output></dd>
        </div>)}
      </dl>
    </article>)} */}
  </section>;
}
