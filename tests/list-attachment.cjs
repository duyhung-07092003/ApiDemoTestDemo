const assert = require("node:assert/strict");
const fs = require("node:fs"), path = require("node:path"), vm = require("node:vm"), ts = require("typescript");
const cache = new Map();
function load(file) {
  file = path.resolve(file);
  if (cache.has(file)) return cache.get(file);
  const module = { exports: {} }; cache.set(file, module.exports);
  const code = ts.transpileModule(fs.readFileSync(file, "utf8"), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
  vm.runInNewContext(code, { module, exports: module.exports, require: name => load(name.startsWith("@/") ? name.slice(2) + ".ts" : path.resolve(path.dirname(file), name + ".ts")) });
  return module.exports;
}
const { initialInvoice } = load("lib/softdreams/invoice.ts");
const { htmlInvoiceIssues, buildHtmlInvoiceBatch } = load("lib/softdreams/html-invoice.ts");
const { invoiceRequestView } = load("lib/softdreams/invoice-request-view.ts");
const { replacementIssues, buildReplacementBody, initialReplacement } = load("lib/softdreams/replacement-invoice.ts");
const { adjustmentIssues, buildAdjustmentBody } = load("lib/softdreams/adjustment-invoice.ts");
const { issueBody, issueInvoiceIssues } = load("lib/softdreams/import-and-issue.ts");
const fresh = () => ({ ...structuredClone(initialInvoice), pattern: "1C26TAA", date: "2026-12-03" });
const negative = (row, amount) => ({ ...row, name: "Giá trị âm", feature: "1", totalOverride: String(amount), vatAmountOverride: "0", amountOverride: String(amount) });
const options = { ...structuredClone(initialReplacement), originalIkey: "original" };
const invoice = fresh();
invoice.products = [{ ...invoice.products[0], totalOverride: "100", vatAmountOverride: "0", amountOverride: "100" }, negative(invoice.products[0], -200)];
const issueFields = issues => Array.from(issues.filter(issue => issue.field.startsWith("listAttach")), issue => issue.field).sort();
const expected = ["listAttachDate", "listAttachNum"];
assert.deepEqual(issueFields(htmlInvoiceIssues(invoice, "single")), expected);
assert.deepEqual(issueFields(replacementIssues(invoice, "single", options)), expected);
assert.deepEqual(issueFields(adjustmentIssues(invoice, "single", options)), expected);
assert.deepEqual(issueFields(issueInvoiceIssues({ ...invoice, issueInvNo: "" }, "single")), expected);
const bodies = () => [buildHtmlInvoiceBatch([invoice], ["single"]), issueBody([{ ...invoice, issueInvNo: "" }], ["single"], true).XmlData, buildReplacementBody(invoice, "single", options).XmlData, buildAdjustmentBody(invoice, "single", options).XmlData];
for (const xml of bodies()) {
  assert.match(xml, /<ListAttachNum><\/ListAttachNum>/);
  assert.match(xml, /<ListAttachDate><\/ListAttachDate>/);
  assert.match(invoiceRequestView(xml, [invoice], ["single"]), /<ListAttachDate><\/ListAttachDate>/);
}
invoice.listAttachNum = "BK-1"; invoice.listAttachDate = "2026-12-03";
assert.deepEqual(issueFields(htmlInvoiceIssues(invoice, "single")), []);
assert.match(bodies()[0], /<ListAttachDate>03\/12\/2026<\/ListAttachDate>/);
invoice.products[1] = negative(invoice.products[0], -50);
assert.deepEqual(issueFields(htmlInvoiceIssues(invoice, "single")), []);
assert.match(bodies()[0], /<ListAttachNum>BK-1<\/ListAttachNum>/);
invoice.products[1] = { ...invoice.products[1], totalOverride: "50", amountOverride: "50" };
for (const xml of bodies()) {
  assert.ok(!xml.includes("<ListAttachNum>"));
  assert.ok(!invoiceRequestView(xml, [invoice], ["single"]).includes("<ListAttachDate>"));
}
const invoiceNegative = fresh();
invoiceNegative.products[0] = { ...invoiceNegative.products[0], feature: "1", totalOverride: "100000", amountOverride: "110000" };
invoiceNegative.totalOverride = "-100000";
invoiceNegative.vatAmountOverride = "-10000";
invoiceNegative.amountOverride = "-110000";
assert.deepEqual(issueFields(htmlInvoiceIssues(invoiceNegative, "single")), expected);
const negativeXml = buildHtmlInvoiceBatch([invoiceNegative], ["single"]);
assert.match(negativeXml, /<ListAttachNum><\/ListAttachNum>/);
assert.match(invoiceRequestView(negativeXml, [invoiceNegative], ["single"]), /<ListAttachDate><\/ListAttachDate>/);
for (const xml of [
  issueBody([{ ...invoiceNegative, issueInvNo: "" }], ["single"], true).XmlData,
  buildReplacementBody(invoiceNegative, "single", options).XmlData,
  buildAdjustmentBody(invoiceNegative, "single", options).XmlData,
]) {
  assert.match(xml, /<ListAttachNum><\/ListAttachNum>/);
  assert.match(invoiceRequestView(xml, [invoiceNegative], ["single"]), /<ListAttachDate><\/ListAttachDate>/);
}
invoiceNegative.amountOverride = "";
assert.deepEqual(issueFields(htmlInvoiceIssues(invoiceNegative, "single")), expected);
invoiceNegative.products[0].feature = "2";
assert.deepEqual(issueFields(htmlInvoiceIssues(invoiceNegative, "single")), []);
console.log("PASS: both attachment fields follow any negative Feature 1 goods line across all four API bodies.");
