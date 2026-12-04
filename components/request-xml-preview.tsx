"use client";

import type { XmlScope, XmlSelection } from "@/lib/softdreams/xml-selection";
import { grossSourceTag } from "@/lib/softdreams/invoice-gross";

function matchesSel(sel: XmlSelection, tagName: string | undefined, invIdx: number, activeProd: number | null, activeFee_: number | null): boolean {
  if (!tagName || sel.tag !== tagName || sel.invoiceIndex !== invIdx) return false;
  if (sel.scope === "product") return activeProd === sel.index;
  if (sel.scope === "fee") return activeFee_ === sel.index;
  return activeProd === null && activeFee_ === null;
}

export function HighlightedXml({ text, selection, errorSelections, activeSelection }: {
  text: string;
  selection: XmlSelection | null;
  errorSelections?: XmlSelection[];
  activeSelection?: XmlSelection | null;
}) {
  const segments = text.split(/(<\/?[A-Za-z_][\w:.-]*(?:\s[^<>]*?)?\/?>)/g);
  let insideElementValue = false;
  let productCount = -1;
  let feeCount = -1;
  let invoiceIndex = -1;
  let activeProduct: number | null = null;
  let activeFee: number | null = null;
  const correctiveRequest = /^\s*<(?:ReplaceInv|AdjustInv)(?:\s|>)/.test(text);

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
        const isNewIkey = correctiveRequest && tagName === "Ikey" && invoiceIndex >= 0;
        if ((tagName === "Invoice" || tagName === "ReplaceInv" || tagName === "AdjustInv") && !isClosingTag) { invoiceIndex += 1; productCount = -1; feeCount = -1; }
        if (tagName === "Product") {
          if (isClosingTag) activeProduct = null;
          else { productCount += 1; activeProduct = productCount; }
        }
        if (tagName === "InvoiceFee") {
          if (isClosingTag) activeFee = null;
          else { feeCount += 1; activeFee = feeCount; }
        }

        const isFocused = !!selection && matchesSel(selection, tagName, invoiceIndex, activeProduct, activeFee);
        const isActive = !!activeSelection && matchesSel(activeSelection, tagName, invoiceIndex, activeProduct, activeFee);
        const isError = !!errorSelections?.some(s => matchesSel(s, tagName, invoiceIndex, activeProduct, activeFee));

        if (isClosingTag) insideElementValue = false;
        else if (!isSelfClosingTag) insideElementValue = true;

        const stateClass = isActive ? " xml-tag-active" : isFocused ? " xml-tag-focused" : "";
        const errorClass = isError ? " xml-tag-error" : "";

        return (
          <span className={`xml-tag${isNewIkey ? " corrective-new-ikey" : ""}${stateClass}${errorClass}`} data-xml-preview-tag={tagName} data-invoice-index={invoiceIndex} data-xml-preview-scope={activeProduct !== null ? "product" : activeFee !== null ? "fee" : "invoice"} data-xml-preview-index={activeProduct ?? activeFee ?? undefined} key={index}>
            {segment}
          </span>
        );
      })}
    </>
  );
}

export function findRawXmlHighlightRanges(requestText: string, xmlText: string, selection: XmlSelection | null, errorSelections?: XmlSelection[], activeSelection?: XmlSelection | null) {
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
  const correctiveRequest = /^\s*<(?:ReplaceInv|AdjustInv)(?:\s|>)/.test(xmlText);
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
      const isNewIkey = correctiveRequest && name === "Ikey" && invoiceIndex >= 0;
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

      const isFocused = !!selection && matchesSel(selection, name, invoiceIndex, activeProduct, activeFee);
      const isActive = !!activeSelection && matchesSel(activeSelection, name, invoiceIndex, activeProduct, activeFee);
      const isError = !!errorSelections?.some(s => matchesSel(s, name, invoiceIndex, activeProduct, activeFee));

      const baseClass = isActive ? "json-active" : isFocused ? "json-focus" : "raw-xml-tag";
      className = isError ? baseClass + " json-error" : baseClass;
      if (isNewIkey) className += " corrective-new-ikey";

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

export type CorrectiveRequestField = "Ikey" | "Pattern";

export function findCorrectiveRequestFieldRanges(requestText: string, selectedField: CorrectiveRequestField | null = null) {
  const bodyStart = requestText.indexOf("\n\n") + 2;
  if (bodyStart < 2) return [];
  const bodyText = requestText.slice(bodyStart);
  return (["Ikey", "Pattern"] as const).flatMap<{ start: number; end: number; className: string; requestField: CorrectiveRequestField; preserveSyntaxColor: boolean }>((field) => {
    const match = new RegExp(`^  "${field}": "(?:\\\\.|[^"\\\\])*"`, "m").exec(bodyText);
    if (!match) return [];
    const start = bodyStart + match.index;
    const end = start + match[0].length;
    if (field === "Ikey") {
      const keyEnd = start + match[0].indexOf(":") + 1;
      return [
        { start, end: keyEnd, className: `corrective-original-ikey corrective-request-field${selectedField === field ? " request-field-selected" : ""}`, requestField: field, preserveSyntaxColor: false },
        { start: keyEnd, end, className: "corrective-request-field", requestField: field, preserveSyntaxColor: true },
      ];
    }
    return [{ start, end, className: "corrective-request-field", requestField: field, preserveSyntaxColor: true }];
  });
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
  element.querySelector<HTMLElement>('input:not([type="hidden"]), textarea, select, output[tabindex], .styled-select-trigger, .date-picker-trigger')?.focus({ preventScroll: true });
  return true;
}

export function focusXmlFormField(panel: HTMLElement | null, selection: XmlSelection, customTags: Record<string, string> = {}) {
  if (!panel) return false;
  const customId = selection.scope === "invoice" ? customTags[selection.tag] : undefined;
  if (customId && focusFormElement(panel.querySelector<HTMLElement>(`#${CSS.escape(customId)}`))) return true;
  const sourceTag = selection.scope === "invoice" ? grossSourceTag(selection.tag) : undefined;
  const fields = Array.from(panel.querySelectorAll<HTMLElement>("[data-xml-tag]"));
  const matchesScope = (element: HTMLElement) => (element.dataset.xmlScope ?? "invoice") === selection.scope &&
    (selection.index === undefined || Number(element.dataset.xmlIndex) === selection.index);
  const field = fields.find(element => matchesScope(element) &&
    (element.dataset.xmlTag === selection.tag || element.dataset.xmlSourceTag === selection.tag)) ??
    (sourceTag ? fields.find(element => matchesScope(element) &&
      (element.dataset.xmlTag === sourceTag || element.dataset.xmlSourceTag === sourceTag)) : undefined);
  return focusFormElement(field ?? null);
}
