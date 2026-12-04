"use client";

import { useState } from "react";
import { ChevronDown, Check, Search } from "lucide-react";
import { Select } from "@base-ui/react/select";

export type StyledSelectBadge = { label: string; tone?: "danger" | "success" };
export type StyledSelectOption = { value: string | number; label: string; disabled?: boolean; keywords?: string; status?: string; tone?: "danger" | "success"; menuLabel?: string; description?: string; badges?: StyledSelectBadge[] };

const normalizeSearch = (value: string) => value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/đ/gi, "d").toLowerCase();

export function StyledSelect({ value, options, onChange, disabled, className = "", popupClassName = "", searchable = false, searchPlaceholder = "Tìm kiếm...", placeholder = "Chọn một mục" }: {
  value: string | number;
  options: StyledSelectOption[];
  onChange: (value: string) => void;
  disabled?: boolean;
  className?: string;
  popupClassName?: string;
  searchable?: boolean;
  searchPlaceholder?: string;
  placeholder?: string;
}) {
  const [search, setSearch] = useState("");
  const selected = options.find((option) => String(option.value) === String(value));
  const needle = normalizeSearch(search.trim());
  const visibleOptions = needle ? options.filter((option) => normalizeSearch(`${option.label} ${option.description ?? ""} ${option.badges?.map((badge) => badge.label).join(" ") ?? ""} ${option.keywords ?? ""}`).includes(needle)) : options;
  const optionContent = (option: StyledSelectOption) => <span className="styled-select-option-content"><span>{option.label}</span>{option.status && <span className={`styled-select-status ${option.tone ?? ""}`}>{option.status}</span>}</span>;
  const menuContent = (option: StyledSelectOption) => option.description || option.badges?.length ? <span className="styled-select-rich-option"><span className="styled-select-rich-details"><strong>{option.menuLabel ?? option.label}</strong>{option.description && <small>{option.description}</small>}</span><span className="styled-select-rich-badges">{option.badges?.map((badge) => <span key={badge.label} className={`styled-select-rich-badge ${badge.tone ?? ""}`}>{badge.label}</span>)}</span></span> : optionContent(option);
  return <Select.Root value={String(value)} onValueChange={(next) => { if (next !== null) onChange(next); }} onOpenChange={(open) => { if (!open) setSearch(""); }} disabled={disabled}>
    <Select.Trigger className={`styled-select-trigger ${className}`} aria-label={selected?.label ?? placeholder}>
      <Select.Value>{selected ? optionContent(selected) : <span className="styled-select-placeholder">{placeholder}</span>}</Select.Value><ChevronDown size={16} aria-hidden="true" />
    </Select.Trigger>
    <Select.Portal>
      <Select.Positioner className="styled-select-positioner" sideOffset={6} alignItemWithTrigger={false}>
        <Select.Popup className={`styled-select-popup ${popupClassName}`}>
          {searchable && <div className="styled-select-search"><Search size={15} aria-hidden="true" /><input ref={node => { if (node && document.activeElement !== node) node.focus({ preventScroll: true }); }} value={search} onChange={(event) => setSearch(event.target.value)} onKeyDown={(event) => {
            event.stopPropagation();
            if (event.key !== "Enter" || event.nativeEvent.isComposing) return;
            event.preventDefault();
            event.currentTarget.closest(".styled-select-popup")?.querySelector<HTMLElement>('.styled-select-item:not([data-disabled])')?.click();
          }} placeholder={searchPlaceholder} aria-label={searchPlaceholder} /></div>}
          <Select.List className="styled-select-list">
            {visibleOptions.map((option) => <Select.Item className="styled-select-item" key={String(option.value)} value={String(option.value)} disabled={option.disabled} data-tone={option.tone}>
              <Select.ItemText className="styled-select-item-text">{menuContent(option)}</Select.ItemText><Select.ItemIndicator className="styled-select-check"><Check size={15} /></Select.ItemIndicator>
            </Select.Item>)}
            {!visibleOptions.length && <div className="styled-select-empty">Không tìm thấy kết quả phù hợp</div>}
          </Select.List>
        </Select.Popup>
      </Select.Positioner>
    </Select.Portal>
  </Select.Root>;
}
