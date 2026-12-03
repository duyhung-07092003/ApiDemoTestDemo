"use client";

import type { XmlScope, XmlSelection } from "@/lib/softdreams/xml-selection";

export function HighlightedXml({ text, selection }: { text: string; selection: XmlSelection | null }) {
  const segments = text.split(/(<\/?[A-Za-z_][\w:.-]*(?:\s[^<>]*?)?\/?>)/g);
  let insideElementValue = false;
  let productCount = -1;
  let feeCount = -1;
  let invoiceIndex = -1;
  let activeProduct: number | null = null;
  let activeFee: number | null = null;

  return (
    <>
      {segments.map((segment, index) => {
        const isTag = /^<\/?[A-Za-z_][\w:.-]*(?:\s[^<>]*?)?\/?>$/.test(segment);
        if (!isTag) {
          return insideElementValue && /\S/.test(segment) ? (
            <span className="xml-value" key={index}>
              {segment}
            </span>
          ) : (
            <span key={index}>{segment}</span>
          );
        }

        const isClosingTag = /^<\//.test(segment);
        const isSelfClosingTag = /\/>$/.test(segment);
        const tagName = segment.match(/^<\/?([A-Za-z_][\w:.-]*)/)?.[1];
        if ((tagName === "Invoice" || tagName === "ReplaceInv" || tagName === "AdjustInv") && !isClosingTag) { invoiceIndex += 1; productCount = -1; feeCount = -1; }
        if (tagName === "Product") {
          if (isClosingTag) activeProduct = null;
          else { productCount += 1; activeProduct = productCount; }
        }
        if (tagName === "InvoiceFee") {
          if (isClosingTag) activeFee = null;
          else { feeCount += 1; activeFee = feeCount; }
        }
        const matchesScope = selection?.scope === "product" ? activeProduct === selection.index
          : selection?.scope === "fee" ? activeFee === selection.index
          : activeProduct === null && activeFee === null;
        const isFocused = tagName === selection?.tag && matchesScope && invoiceIndex === selection?.invoiceIndex;
        if (isClosingTag) insideElementValue = false;
        else if (!isSelfClosingTag) insideElementValue = true;

        return (
          <span className={`xml-tag${isFocused ? " xml-tag-focused" : ""}`} data-xml-preview-tag={tagName} data-invoice-index={invoiceIndex} data-xml-preview-scope={activeProduct !== null ? "product" : activeFee !== null ? "fee" : "invoice"} data-xml-preview-index={activeProduct ?? activeFee ?? undefined} key={index}>
            {segment}
          </span>
        );
      })}
    </>
  );
}

export function findRawXmlHighlightRanges(requestText: string, xmlText: string, selection: XmlSelection | null) {
  const bodyStart = requestText.indexOf("\n\n") + 2;
  const serializedXml = JSON.stringify(xmlText);
  const xmlValueStart = requestText.indexOf(serializedXml, bodyStart);
  if (bodyStart < 2 || xmlValueStart < 0) return [];
  const matches: Array<{ start: number; end: number; className: string; xmlSelection?: XmlSelection }> = [];
  let productCount = -1;
  let feeCount = -1;
  let invoiceIndex = -1;
  let activeProduct: number | null = null;
  let activeFee: number | null = null;
  const segments = xmlText.split(/(<\/?[A-Za-z_][\w:.-]*(?:\s[^<>]*?)?\/?>)/g);
  let serializedOffset = 0;
  let insideElementValue = false;
  for (const segment of segments) {
    const serializedLength = JSON.stringify(segment).length - 2;
    const isTag = /^<\/?[A-Za-z_][\w:.-]*(?:\s[^<>]*?)?\/?>$/.test(segment);
    let className: string | undefined;
    let xmlSelection: XmlSelection | undefined;
    if (isTag) {
      const closing = /^<\//.test(segment);
      const selfClosing = /\/>$/.test(segment);
      const name = segment.match(/^<\/?([A-Za-z_][\w:.-]*)/)?.[1];
      if ((name === "Invoice" || name === "ReplaceInv" || name === "AdjustInv") && !closing) { invoiceIndex += 1; productCount = -1; feeCount = -1; }
      if (name === "Product") {
        if (closing) activeProduct = null;
        else { productCount += 1; activeProduct = productCount; }
      }
      if (name === "InvoiceFee") {
        if (closing) activeFee = null;
        else { feeCount += 1; activeFee = feeCount; }
      }
      if (name && invoiceIndex >= 0) xmlSelection = { tag: name, invoiceIndex, scope: activeProduct !== null ? "product" : activeFee !== null ? "fee" : "invoice", ...(activeProduct !== null || activeFee !== null ? { index: activeProduct ?? activeFee! } : {}) };
      const matchesScope = selection?.scope === "product" ? activeProduct === selection.index
        : selection?.scope === "fee" ? activeFee === selection.index
        : activeProduct === null && activeFee === null;
      className = selection?.tag === name && matchesScope && invoiceIndex === selection?.invoiceIndex ? "json-focus" : "raw-xml-tag";
      if (closing) insideElementValue = false;
      else if (!selfClosing) insideElementValue = true;
    } else if (insideElementValue && /\S/.test(segment)) className = "raw-xml-value";
    if (className) {
      const start = xmlValueStart + 1 + serializedOffset;
      const end = start + serializedLength;
      matches.push({ start, end, className, xmlSelection });
    }
    serializedOffset += serializedLength;
  }
  return matches;
}

export function findRawXmlValueRange(requestText: string, xmlText: string) {
  const bodyStart = requestText.indexOf("\n\n") + 2;
  const serializedXml = JSON.stringify(xmlText);
  const start = requestText.indexOf(serializedXml, bodyStart);
  return bodyStart >= 2 && start >= 0 ? { start, end: start + serializedXml.length } : undefined;
}

export function xmlSelectionFromClick(target: EventTarget, invoiceCount: number): XmlSelection | null {
  if (!(target instanceof Element)) return null;
  const node = target.closest<HTMLElement>("[data-xml-preview-tag]");
  if (!node?.dataset.xmlPreviewTag) return null;
  const invoiceIndex = Number(node.dataset.invoiceIndex);
  if (!Number.isInteger(invoiceIndex) || invoiceIndex < 0 || invoiceIndex >= invoiceCount) return null;
  const scope = node.dataset.xmlPreviewScope as XmlScope | undefined;
  if (scope !== "invoice" && scope !== "product" && scope !== "fee") return null;
  const rawIndex = node.dataset.xmlPreviewIndex;
  const index = rawIndex === undefined ? undefined : Number(rawIndex);
  if (index !== undefined && (!Number.isInteger(index) || index < 0)) return null;
  return { tag: node.dataset.xmlPreviewTag, invoiceIndex, scope, ...(index === undefined ? {} : { index }) };
}

export function focusFormElement(element: HTMLElement | null) {
  if (!element) return false;
  document.querySelectorAll("[data-issue-focused]").forEach(node => node.removeAttribute("data-issue-focused"));
  let details = element.closest("details");
  while (details) { details.open = true; details = details.parentElement?.closest("details") ?? null; }
  element.setAttribute("data-issue-focused", "true");
  element.scrollIntoView({ behavior: "smooth", block: "center" });
  element.querySelector<HTMLElement>('input:not([type="hidden"]), textarea, select, .styled-select-trigger, .date-picker-trigger')?.focus({ preventScroll: true });
  return true;
}

export function focusXmlFormField(panel: HTMLElement | null, selection: XmlSelection, customTags: Record<string, string> = {}) {
  if (!panel) return false;
  const customId = selection.scope === "invoice" ? customTags[selection.tag] : undefined;
  if (customId && focusFormElement(panel.querySelector<HTMLElement>(`#${CSS.escape(customId)}`))) return true;
  const field = Array.from(panel.querySelectorAll<HTMLElement>("[data-xml-tag]")).find(element =>
    element.dataset.xmlTag === selection.tag && (element.dataset.xmlScope ?? "invoice") === selection.scope &&
    (selection.index === undefined || Number(element.dataset.xmlIndex) === selection.index));
  return focusFormElement(field ?? null);
}
