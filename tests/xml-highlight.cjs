const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const ts = require("typescript");
const React = require("react");
const { renderToStaticMarkup } = require("react-dom/server");
const cache = new Map();
function load(file) {
  file = path.resolve(file);
  if (cache.has(file)) return cache.get(file);
  const module = { exports: {} };
  const code = ts.transpileModule(fs.readFileSync(file, "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX },
  }).outputText;
  const localRequire = name => {
    if (!name.startsWith(".") && !name.startsWith("@/")) return require(name);
    const base = name.startsWith("@/") ? path.resolve(name.slice(2)) : path.resolve(path.dirname(file), name);
    return load(fs.existsSync(base + ".ts") ? base + ".ts" : base + ".tsx");
  };
  vm.runInNewContext(code, { module, exports: module.exports, require: localRequire, document: { querySelectorAll: () => [] }, CSS: { escape: value => value } });
  cache.set(file, module.exports);
  return module.exports;
}
const { HighlightedXml, findCorrectiveRequestFieldRanges, findRawXmlHighlightRanges, focusXmlFormField } = load("components/request-xml-preview.tsx");
const { computeErrorXmls } = load("lib/softdreams/use-xml-highlight.ts");
const { formatSoftdreamsRequest } = load("lib/softdreams/request-preview.ts");
const { issueFieldToXmlSelection } = load("lib/softdreams/xml-selection.ts");
const plain = value => JSON.parse(JSON.stringify(value));

for (const [api, root] of [["invoice", "Invoice"], ["import-and-issue", "Invoice"], ["replace-invoice", "ReplaceInv"], ["adjust-invoice", "AdjustInv"]]) {
  const xml = `<${root}><ArisingDate>03/12/2026</ArisingDate><Products><Product><Feature>1</Feature><Amount>100</Amount></Product></Products><InvoiceFees><InvoiceFee><Amount>5</Amount></InvoiceFee></InvoiceFees><InvNo>123</InvNo></${root}>`;
  const focused = { tag: "Feature", scope: "product", index: 0, invoiceIndex: 0 };
  const active = { tag: "ArisingDate", scope: "invoice", invoiceIndex: 0 };
  const errors = computeErrorXmls([{ field: "date" }, { field: "products[0].amountOverride" }, { field: "fees[0].amount" }], 0);
  const html = renderToStaticMarkup(React.createElement(HighlightedXml, { text: xml, selection: focused, activeSelection: active, errorSelections: errors }));
  assert.match(html, /xml-tag-active xml-tag-error/);
  assert.match(html, /xml-tag-focused/);
  const request = formatSoftdreamsRequest("https://example.com", api, { XmlData: xml });
  const ranges = findRawXmlHighlightRanges(request, xml, focused, errors, active);
  assert.equal(ranges.filter(range => range.className === "json-focus").length, 2, api);
  assert.equal(ranges.filter(range => range.className === "json-active json-error").length, 2, api);
  assert.equal(ranges.filter(range => range.className.includes("json-error")).length, 6, api);
  assert.deepEqual(plain(ranges.find(range => range.xmlSelection?.tag === "InvNo").xmlSelection), { tag: "InvNo", scope: "invoice", invoiceIndex: 0 });
}

for (const [api, root] of [["replace-invoice", "ReplaceInv"], ["adjust-invoice", "AdjustInv"]]) {
  const xml = `<${root}><Ikey>NEW_001</Ikey></${root}>`;
  const request = formatSoftdreamsRequest("https://example.com", api, { Ikey: "ORIGINAL_001", Pattern: "1C26TTS", XmlData: xml });
  const fieldRanges = findCorrectiveRequestFieldRanges(request, "Pattern");
  const originalRanges = fieldRanges.filter(range => range.requestField === "Ikey");
  const patternRange = fieldRanges.find(range => range.requestField === "Pattern");
  assert.equal(request.slice(originalRanges[0].start, originalRanges[0].end), '  "Ikey":');
  assert.equal(request.slice(originalRanges[1].start, originalRanges[1].end), ' "ORIGINAL_001"');
  assert.equal(originalRanges[1].className, "corrective-request-field");
  assert.equal(originalRanges[1].preserveSyntaxColor, true);
  const selectedIkeyRanges = findCorrectiveRequestFieldRanges(request, "Ikey").filter(range => range.requestField === "Ikey");
  assert.ok(selectedIkeyRanges[0].className.includes("request-field-selected"));
  assert.ok(!selectedIkeyRanges[1].className.includes("request-field-selected"));
  assert.equal(request.slice(patternRange.start, patternRange.end), '  "Pattern": "1C26TTS"');
  assert.equal(patternRange.className, "corrective-request-field");
  assert.equal(patternRange.preserveSyntaxColor, true);
  assert.ok(!originalRanges[0].className.includes("request-field-selected"));
  assert.match(renderToStaticMarkup(React.createElement(HighlightedXml, { text: xml, selection: null })), /xml-value">NEW_001/);
  const newRanges = findRawXmlHighlightRanges(request, xml, null).filter(range => range.className.includes("corrective-new-ikey"));
  assert.equal(newRanges.length, 2, api);
  assert.ok(newRanges.every(range => request.slice(range.start, range.end).includes("Ikey")));
}
assert.equal(findCorrectiveRequestFieldRanges(formatSoftdreamsRequest("https://example.com", "replace-invoice", { XmlData: "<ReplaceInv/>" })).length, 0);

const batch = "<Invoices>" + [0, 1].map(() => "<Invoice><Products><Product><Feature>1</Feature></Product></Products></Invoice>").join("") + "</Invoices>";
const request = formatSoftdreamsRequest("https://example.com", "import-and-issue", { XmlData: batch });
const ranges = findRawXmlHighlightRanges(request, batch, { tag: "Feature", scope: "product", index: 0, invoiceIndex: 1 });
const focused = ranges.filter(range => range.className === "json-focus");
assert.equal(focused.length, 2);
assert.ok(focused.every(range => range.xmlSelection.invoiceIndex === 1));
assert.deepEqual(plain(issueFieldToXmlSelection("issueInvNo", 1)), { tag: "InvNo", scope: "invoice", invoiceIndex: 1 });
assert.equal(computeErrorXmls([{ field: "products[0].vat" }, { field: "products[0].vatRate" }], 0).length, 1);
const field = (tag, source) => ({ dataset: { xmlTag: tag, xmlSourceTag: source, xmlScope: "invoice" }, closest: () => null, setAttribute: () => {}, scrollIntoView: () => {}, querySelector: () => ({ focus: () => {} }) });
const panel = fields => ({ querySelectorAll: () => fields, querySelector: () => null });
assert.equal(focusXmlFormField(panel([field("GrossKTPVDC", "Total")]), { tag: "GrossKTPVDC", scope: "invoice", invoiceIndex: 0 }), true);
assert.equal(focusXmlFormField(panel([field("GrossKTPVDC", "Total")]), { tag: "Total", scope: "invoice", invoiceIndex: 0 }), true);
assert.equal(focusXmlFormField(panel([field("Total")]), { tag: "GrossValue8", scope: "invoice", invoiceIndex: 0 }), true);
assert.equal(focusXmlFormField(panel([field("VATAmount")]), { tag: "VatAmountNoVAT", scope: "invoice", invoiceIndex: 0 }), true);
assert.equal(focusXmlFormField(panel([field("Amount")]), { tag: "Amount10", scope: "invoice", invoiceIndex: 0 }), true);
console.log("PASS: XML and request highlights across all four invoice APIs, Gross-to-total field links, batch selection, product/fee errors, and InvNo links.");
