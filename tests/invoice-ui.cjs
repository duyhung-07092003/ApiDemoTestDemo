const assert = require("node:assert/strict");
const fs = require("node:fs"), path = require("node:path"), vm = require("node:vm"), ts = require("typescript");
const React = require("react"), { renderToStaticMarkup } = require("react-dom/server");
const cache = new Map();
function load(file) {
  file = path.resolve(file);
  if (cache.has(file)) return cache.get(file);
  const module = { exports: {} }; cache.set(file, module.exports);
  const code = ts.transpileModule(fs.readFileSync(file, "utf8"), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX } }).outputText;
  const localRequire = name => {
    if (!name.startsWith(".") && !name.startsWith("@/")) return require(name);
    const base = name.startsWith("@/") ? path.resolve(name.slice(2)) : path.resolve(path.dirname(file), name);
    return load(fs.existsSync(base + ".ts") ? base + ".ts" : base + ".tsx");
  };
  vm.runInNewContext(code, { module, exports: module.exports, require: localRequire, URL });
  return module.exports;
}
const { InvoiceBatchManager } = load("components/invoice-batch-manager.tsx");
const { createInvoiceIkey } = load("lib/softdreams/invoice-batch.ts");
const { InvoiceApiRequestPanel } = load("components/invoice-api-request-panel.tsx");
const { CancelInvoiceSandbox } = load("components/cancel-invoice-sandbox.tsx");
const { XmlValidator } = load("components/xml-validator.tsx");
const { ImportInvoiceForm } = load("components/import-invoice-form.tsx");
const { initialInvoice } = load("lib/softdreams/invoice.ts");
const noop = () => {};
const firstIkey = createInvoiceIkey(), secondIkey = createInvoiceIkey();
assert.match(firstIkey, /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
assert.notEqual(firstIkey, secondIkey); // VM has no crypto: cover the HTTP fallback used by add/clone.
const render = (component, props) => renderToStaticMarkup(React.createElement(component, props));
const managerProps = { count: 2, selected: 0, issueCounts: [0, 1], options: [{ value: 0, label: "Invoice A" }, { value: 1, label: "Invoice B" }], filter: "all", onFilterChange: noop, onSelect: noop, onAdd: noop, onRemove: noop };
const manager = render(InvoiceBatchManager, managerProps);
for (const text of ["Gói hóa đơn", "Thêm hóa đơn", "Nhân bản", "Có lỗi", "Đủ dữ liệu", "Chọn hóa đơn đang nhập"]) assert.ok(manager.includes(text));
const one = render(InvoiceBatchManager, { ...managerProps, count: 1, issueCounts: [0] });
assert.match(one, /disabled=""[^>]*>[^<]*<svg[^]*?Xóa<\/button>/);
const full = render(InvoiceBatchManager, { ...managerProps, count: 50, issueCounts: Array(50).fill(0) });
assert.equal((full.match(/class="subtle-button" disabled=""/g) || []).length, 2);
for (const api of ["invoice", "import-and-issue"]) {
  const html = render(InvoiceApiRequestPanel, { api, domain: "https://test7802.softdreams.vn", body: { XmlData: "<Invoices></Invoices>" }, sampleText: "{}", invoiceCount: 1, focusedXml: null, onXmlSelection: noop, warning: "", ariaLabel: "Request preview", preview: React.createElement("div"), showSample: false });
  for (const text of ["Request mẫu (chỉ xem)", "Request đầy đủ", "XmlData", "Hóa đơn xem trước", "Sao chép"]) assert.ok(html.includes(text), `${api}: ${text}`);
  assert.ok(!html.includes("Xem dễ đọc"));
  assert.ok(!html.includes("Phản hồi mẫu"));
}
const cancel = render(CancelInvoiceSandbox, { domain: "https://test7802.softdreams.vn", strips: [], registeredTemplates: [], stripsLoading: false, stripsError: "" });
assert.ok(!cancel.includes("API có thể xử lý theo 3 cách"));
assert.ok(cancel.includes("Chọn loại dải hóa đơn"));
assert.ok(!cancel.includes("Tiếp tục: mở form hủy"));
assert.ok(!cancel.includes("onboarding-continue"));
const adjustmentForm = render(ImportInvoiceForm, { value: initialInvoice, onChange: noop, issues: [], explanation: null, onCloseExplanation: noop, mode: "single", rootTag: "AdjustInv" });
assert.ok(adjustmentForm.indexOf('id="invoice-field-amountOverride"') < adjustmentForm.indexOf('id="invoice-field-adjustmentType"'));
assert.ok(adjustmentForm.indexOf('id="invoice-field-adjustmentType"') < adjustmentForm.indexOf('id="invoice-field-amountInWords"'));
assert.ok(adjustmentForm.includes('data-xml-tag="Type"'));
assert.ok(!render(ImportInvoiceForm, { value: initialInvoice, onChange: noop, issues: [], explanation: null, onCloseExplanation: noop, mode: "single", rootTag: "ReplaceInv" }).includes('id="invoice-field-adjustmentType"'));
for (const [api, label] of [["invoice", "importInvoice"], ["import-and-issue", "importAndIssueInvoice"], ["replace-invoice", "replaceInvoice"], ["adjust-invoice", "adjustInvoice"]]) {
  const validator = render(XmlValidator, { currentXml: "<Invoices/>", currentContext: { api, profile: "tt78", vatMode: "single", specialInvoice: "0", pattern: "1C26TTS", serial: "" } });
  assert.ok(validator.includes(label), `${api}: API hiện hành`);
  for (const duplicate of ["API cần kiểm tra", "Loại form / mẫu hóa đơn", "Kiểu thuế của form", "Hàng hóa đặc trưng của dải", "Pattern · kiểm tra năm / MTT", "Serial · ký hiệu dải"]) assert.ok(!validator.includes(duplicate), `${api}: ${duplicate}`);
  assert.equal(validator.includes("OrigDate · Ngày hóa đơn gốc"), api === "replace-invoice" || api === "adjust-invoice");
}
console.log("PASS: shared invoice controls and request panels; cancelInvoice opens with range selection.");
