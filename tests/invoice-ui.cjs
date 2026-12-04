const assert = require("node:assert/strict");
const fs = require("node:fs"),
  path = require("node:path"),
  vm = require("node:vm"),
  ts = require("typescript");
const React = require("react"),
  { renderToStaticMarkup } = require("react-dom/server");
const cache = new Map();
function load(file) {
  file = path.resolve(file);
  if (cache.has(file)) return cache.get(file);
  const module = { exports: {} };
  cache.set(file, module.exports);
  const code = ts.transpileModule(fs.readFileSync(file, "utf8"), {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
      jsx: ts.JsxEmit.ReactJSX,
    },
  }).outputText;
  const localRequire = (name) => {
    if (!name.startsWith(".") && !name.startsWith("@/")) return require(name);
    const base = name.startsWith("@/")
      ? path.resolve(name.slice(2))
      : path.resolve(path.dirname(file), name);
    return load(fs.existsSync(base + ".ts") ? base + ".ts" : base + ".tsx");
  };
  vm.runInNewContext(code, {
    module,
    exports: module.exports,
    require: localRequire,
    URL,
  });
  return module.exports;
}
const { InvoiceBatchManager } = load("components/invoice-batch-manager.tsx");
const { createInvoiceIkey } = load("lib/softdreams/invoice-batch.ts");
const { InvoiceApiRequestPanel, RequestEndpoint } = load(
  "components/invoice-api-request-panel.tsx",
);
const { CancelInvoiceSandbox } = load("components/cancel-invoice-sandbox.tsx");
const { XmlValidator } = load("components/xml-validator.tsx");
const { InvoiceSetupWizard } = load("components/invoice-setup-wizard.tsx");
const { ImportInvoiceForm } = load("components/import-invoice-form.tsx");
const { LiveInvoiceSend } = load("components/live-invoice-send.tsx");
const { initialInvoice } = load("lib/softdreams/invoice.ts");
const noop = () => {};
const firstIkey = createInvoiceIkey(),
  secondIkey = createInvoiceIkey();
assert.match(
  firstIkey,
  /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/,
);
assert.notEqual(firstIkey, secondIkey); // VM has no crypto: cover the HTTP fallback used by add/clone.
const render = (component, props) =>
  renderToStaticMarkup(React.createElement(component, props));
const managerProps = {
  count: 2,
  selected: 0,
  issueCounts: [0, 1],
  options: [
    { value: 0, label: "Invoice A" },
    { value: 1, label: "Invoice B" },
  ],
  filter: "all",
  onFilterChange: noop,
  onSelect: noop,
  onAdd: noop,
  onRemove: noop,
};
const manager = render(InvoiceBatchManager, managerProps);
for (const text of [
  "Gói hóa đơn",
  "Thêm hóa đơn",
  "Nhân bản",
  "Có lỗi",
  "Đủ dữ liệu",
  "Chọn hóa đơn đang nhập",
])
  assert.ok(manager.includes(text));
const one = render(InvoiceBatchManager, {
  ...managerProps,
  count: 1,
  issueCounts: [0],
});
assert.match(one, /disabled=""[^>]*>[^<]*<svg[^]*?Xóa<\/button>/);
const full = render(InvoiceBatchManager, {
  ...managerProps,
  count: 50,
  issueCounts: Array(50).fill(0),
});
assert.equal(
  (full.match(/class="subtle-button" disabled=""/g) || []).length,
  2,
);
for (const api of ["invoice", "import-and-issue"]) {
  const html = render(InvoiceApiRequestPanel, {
    api,
    domain: "https://test7802.softdreams.vn",
    body: { XmlData: "<Invoices></Invoices>" },
    sampleText: "{}",
    invoiceCount: 1,
    focusedXml: null,
    onXmlSelection: noop,
    warning: "",
    ariaLabel: "Request preview",
    preview: React.createElement("div"),
    showSample: false,
  });
  for (const text of [
    "Request mẫu (chỉ xem)",
    "Request đầy đủ",
    "XmlData",
    "Hóa đơn xem trước",
    "Sao chép",
  ])
    assert.ok(html.includes(text), `${api}: ${text}`);
  assert.ok(!html.includes("Xem dễ đọc"));
  assert.ok(!html.includes("Phản hồi mẫu"));
}
const cancel = render(CancelInvoiceSandbox, {
  domain: "https://test7802.softdreams.vn",
  strips: [],
  registeredTemplates: [],
  stripsLoading: false,
  stripsError: "",
});
assert.ok(!cancel.includes("API có thể xử lý theo 3 cách"));
assert.ok(cancel.includes("Chọn loại dải hóa đơn"));
assert.ok(!cancel.includes("Tiếp tục: mở form hủy"));
assert.ok(!cancel.includes("onboarding-continue"));
const setup = render(InvoiceSetupWizard, {
  rangeType: "",
  strips: [],
  rangeCounts: {},
  registeredTemplates: [],
  tenant: "test7802",
  showAllPatterns: false,
  onShowAllPatternsChange: noop,
  selectedStripKey: "",
  loading: false,
  templateLoading: false,
  error: "",
  mode: "single",
  complete: false,
  onRangeTypeChange: noop,
  onStripChange: noop,
  onModeChange: noop,
  onContinue: noop,
});
assert.ok(
  !setup.includes("https://test7802.softdreams.vn/api/publish/importInvoice"),
);
assert.ok(!setup.includes("onboarding-endpoint"));
assert.ok(setup.includes("invoice-onboarding-step is-vat-mode"));
for (const [api, path] of [
  ["invoice", "publish/importInvoice"],
  ["import-and-issue", "publish/importAndIssueInvoice"],
  ["replace-invoice", "business/replaceInvoice"],
  ["adjust-invoice", "business/adjustInvoice"],
  ["cancel-invoice", "business/cancelInvoice"],
]) {
  const endpoint = render(RequestEndpoint, {
    api,
    domain: "https://test7802.softdreams.vn",
  });
  assert.ok(
    endpoint.includes(`https://test7802.softdreams.vn/api/${path}`),
    `${api}: endpoint in request header`,
  );
  assert.ok(endpoint.includes("request-header-endpoint"), `${api}: endpoint header`);
}
const liveSend = render(LiveInvoiceSend, {
  action: "import-and-issue",
  domain: "https://test7802.softdreams.vn",
  payload: {},
  issueCount: 0,
  label: "Gửi hóa đơn",
  children: React.createElement(InvoiceApiRequestPanel, {
    api: "import-and-issue",
    domain: "https://test7802.softdreams.vn",
    body: { XmlData: "<Invoices/>" },
    sampleText: "{}",
    invoiceCount: 1,
    focusedXml: null,
    onXmlSelection: noop,
    warning: "",
    ariaLabel: "Request",
    preview: React.createElement("div"),
    showSample: false,
  }),
});
assert.ok(
  liveSend.indexOf('class="response-top"') <
    liveSend.indexOf('class="request-send-action"'),
);
assert.ok(
  liveSend.indexOf('class="request-send-action"') <
    liveSend.indexOf('class="response-card live-signing-panel"'),
);
assert.ok(!liveSend.includes('class="compact-send-bar'));
const adjustmentForm = render(ImportInvoiceForm, {
  value: initialInvoice,
  onChange: noop,
  issues: [],
  explanation: null,
  mode: "single",
  rootTag: "AdjustInv",
});
assert.ok(
  adjustmentForm.indexOf('id="invoice-field-amountOverride"') <
    adjustmentForm.indexOf('id="invoice-field-adjustmentType"'),
);
assert.ok(
  adjustmentForm.indexOf('id="invoice-field-adjustmentType"') <
    adjustmentForm.indexOf('id="invoice-field-amountInWords"'),
);
assert.ok(adjustmentForm.includes('data-xml-tag="Type"'));
assert.ok(adjustmentForm.includes('class="adjustment-type-value"'));
assert.match(adjustmentForm, /[234] · Điều chỉnh (?:tăng|giảm|thông tin)/);
assert.ok(
  !render(ImportInvoiceForm, {
    value: initialInvoice,
    onChange: noop,
    issues: [],
    explanation: null,
    mode: "single",
    rootTag: "ReplaceInv",
  }).includes('id="invoice-field-adjustmentType"'),
);
const selectedForm = render(ImportInvoiceForm, {
  value: initialInvoice,
  onChange: noop,
  issues: [],
  explanation: { scope: "invoice", tag: "Total" },
  mode: "single",
});
assert.ok(!selectedForm.includes('class="import-formula"'));
assert.ok(!selectedForm.includes("Khớp công thức gợi ý"));
assert.ok(selectedForm.includes('data-request-selected="true"'));
for (const [api, label] of [
  ["invoice", "importInvoice"],
  ["import-and-issue", "importAndIssueInvoice"],
  ["replace-invoice", "replaceInvoice"],
  ["adjust-invoice", "adjustInvoice"],
]) {
  const validator = render(XmlValidator, {
    currentXml: "<Invoices/>",
    currentContext: {
      api,
      profile: "tt78",
      vatMode: "single",
      specialInvoice: "0",
      pattern: "1C26TTS",
      serial: "",
    },
  });
  assert.ok(validator.includes(label), `${api}: API hiện hành`);
  for (const duplicate of [
    "API cần kiểm tra",
    "Loại form / mẫu hóa đơn",
    "Kiểu thuế của form",
    "Hàng hóa đặc trưng của dải",
    "Pattern · kiểm tra năm / MTT",
    "Serial · ký hiệu dải",
  ])
    assert.ok(!validator.includes(duplicate), `${api}: ${duplicate}`);
  assert.equal(
    validator.includes("OrigDate · Ngày hóa đơn gốc"),
    api === "replace-invoice" || api === "adjust-invoice",
  );
}
console.log(
  "PASS: shared invoice controls and request panels; cancelInvoice opens with range selection.",
);
