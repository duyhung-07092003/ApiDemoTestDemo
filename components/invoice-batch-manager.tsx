"use client";

import type { ReactNode } from "react";
import { Copy, Plus, Trash2 } from "lucide-react";
import { MAX_INVOICES_PER_REQUEST } from "@/lib/softdreams/invoice-batch";
import { StyledSelect, type StyledSelectOption } from "./styled-select";

export type InvoiceListFilter = "all" | "errors" | "valid";

export function InvoiceBatchManager({ count, selected, issueCounts, options, filter, onFilterChange, onSelect, onAdd, onRemove, disabled = false, headerActions }: {
  count: number; selected: number; issueCounts: number[]; options: StyledSelectOption[];
  filter: InvoiceListFilter; onFilterChange: (filter: InvoiceListFilter) => void;
  onSelect: (index: number) => void; onAdd: (copy?: boolean) => void; onRemove: () => void; disabled?: boolean; headerActions?: ReactNode;
}) {
  const invalid = issueCounts.filter(count => count > 0).length;
  return <>
    <section className="invoice-batch-manager" aria-label="Danh sách hóa đơn trong gói">
      <div className="invoice-batch-heading"><div><h3>Gói hóa đơn <span>{count}/{MAX_INVOICES_PER_REQUEST}</span></h3><p>Chọn một hóa đơn để nhập; dữ liệu được giữ khi chuyển hóa đơn.</p></div>{headerActions}</div>
      <div className="invoice-batch-toolbar">
        <div className="invoice-batch-actions">
          <button type="button" className="subtle-button" disabled={disabled || count >= MAX_INVOICES_PER_REQUEST} onClick={() => onAdd()}><Plus size={14} />Thêm hóa đơn</button>
          <button type="button" className="subtle-button" disabled={disabled || count >= MAX_INVOICES_PER_REQUEST} onClick={() => onAdd(true)}><Copy size={14} />Nhân bản</button>
          <button type="button" className="subtle-button" disabled={disabled || count === 1} onClick={onRemove}><Trash2 size={14} />Xóa</button>
        </div>
        <div className="invoice-batch-filters" role="group" aria-label="Lọc danh sách hóa đơn">
          <button type="button" disabled={disabled} data-active={filter === "all" || undefined} onClick={() => onFilterChange("all")}>Tất cả <span>{count}</span></button>
          <button type="button" data-active={filter === "errors" || undefined} disabled={disabled || !invalid} onClick={() => onFilterChange("errors")}>Có lỗi <span className="danger">{invalid}</span></button>
          <button type="button" data-active={filter === "valid" || undefined} disabled={disabled || invalid === count} onClick={() => onFilterChange("valid")}>Đủ dữ liệu <span className="success">{count - invalid}</span></button>
        </div>
      </div>
      <div className="invoice-batch-selector" id="invoice-batch-selector">
        <span>Chọn hóa đơn đang nhập</span>
        <StyledSelect searchable popupClassName="invoice-batch-popup" searchPlaceholder="Tìm theo số hóa đơn, khách hàng hoặc Ikey..." value={selected} disabled={disabled} onChange={next => onSelect(Number(next))} options={options} />
      </div>
      <p className="invoice-batch-note" role="status">{count - invalid}/{count} hóa đơn đủ dữ liệu tại form. Giới hạn công cụ: {MAX_INVOICES_PER_REQUEST} hóa đơn/gói, tối đa 2 MB. Một hóa đơn sai có thể khiến cả gói bị từ chối. Mỗi hóa đơn cần Ikey riêng.</p>
    </section>
    <h3 className="invoice-current-heading">Đang nhập hóa đơn {selected + 1} / {count}</h3>
  </>;
}
