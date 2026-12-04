"use client";

import { useState, type FocusEvent } from "react";
import {
  issueFieldToXmlSelection,
  type XmlScope,
  type XmlSelection,
} from "./xml-selection";

export function computeErrorXmls(
  issues: { field: string }[],
  invoiceIndex: number,
): XmlSelection[] {
  const result: XmlSelection[] = [];
  const seen = new Set<string>();
  for (const issue of issues) {
    const sel = issueFieldToXmlSelection(issue.field, invoiceIndex);
    if (!sel) continue;
    const key = `${sel.tag}:${sel.scope}:${sel.index ?? ""}`;
    if (!seen.has(key)) {
      seen.add(key);
      result.push(sel);
    }
  }
  return result;
}

export function extractXmlTagFromTarget(
  target: EventTarget | null,
  invoiceIndex: number,
): XmlSelection | null {
  const el =
    target instanceof Element
      ? target.closest<HTMLElement>("[data-xml-tag]")
      : null;
  const tag = el?.dataset.xmlTag;
  if (!tag) return null;
  const scope = (el.dataset.xmlScope ?? "invoice") as XmlScope;
  const rawIndex = el.dataset.xmlIndex;
  return {
    tag,
    scope,
    invoiceIndex,
    ...(rawIndex !== undefined ? { index: Number(rawIndex) } : {}),
  };
}

export function useXmlHighlight() {
  const [focusedXml, setFocusedXml] = useState<XmlSelection | null>(null);
  const [activeXml, setActiveXml] = useState<XmlSelection | null>(null);

  function makeFormPanelProps(invoiceIndex: number) {
    return {
      onFocusCapture(event: FocusEvent) {
        const sel = extractXmlTagFromTarget(event.target, invoiceIndex);
        if (sel)
          setFocusedXml((current) =>
            current?.tag === sel.tag &&
            current.scope === sel.scope &&
            current.invoiceIndex === sel.invoiceIndex &&
            current.index === sel.index
              ? current
              : sel,
          );
        else setFocusedXml(null);
        setActiveXml(sel);
      },
      onBlurCapture(event: FocusEvent<HTMLElement>) {
        if (!event.currentTarget.contains(event.relatedTarget as Node | null)) {
          setActiveXml(null);
          setFocusedXml(null);
        }
      },
    };
  }

  return {
    focusedXml,
    setFocusedXml,
    activeXml,
    setActiveXml,
    makeFormPanelProps,
  };
}
