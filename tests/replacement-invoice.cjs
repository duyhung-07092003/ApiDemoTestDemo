const assert = require("node:assert/strict");
const fs = require("node:fs"), path = require("node:path"), vm = require("node:vm"), ts = require("typescript");
const cache = new Map();
function load(file) {
  file = path.resolve(file);
  if (cache.has(file)) return cache.get(file);
  const module = { exports: {} }; cache.set(file, module.exports);
  const code = ts.transpileModule(fs.readFileSync(file, "utf8"), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
  const localRequire = name => load(name.startsWith("@/") ? name.slice(2) + ".ts" : path.resolve(path.dirname(file), name + ".ts"));
  vm.runInNewContext(code, { module, exports: module.exports, require: localRequire, structuredClone });
  return module.exports;
}
const { initialInvoice } = load("lib/softdreams/invoice.ts");
const { initialReplacement, buildReplacementBody, replacementIssues, replacementWarnings, replacementSample, replacementDateIssues } = load("lib/softdreams/replacement-invoice.ts");
const { invoiceRequestView } = load("lib/softdreams/invoice-request-view.ts");
const { ADJUST_REPLACE_REASONS, AVAILABLE_ADJUST_REPLACE_REASONS } = load("lib/softdreams/adjust-replace-reasons.ts");
const fresh = () => ({ invoice: { ...structuredClone(initialInvoice), date: "2026-12-02", ikey: "AUTO_REP_0001", pattern: "1C26TAA" }, options: { ...structuredClone(initialReplacement), originalIkey: "AUTO_ORIG_0001" } });
let { invoice, options } = fresh();
assert.equal(replacementIssues(invoice, "single", options).length, 0);
let body = buildReplacementBody(invoice, "single", options);
assert.equal(body.Ikey, "AUTO_ORIG_0001");
assert.match(body.XmlData, /^<ReplaceInv>/); assert.match(body.XmlData, /<Ikey>AUTO_REP_0001<\/Ikey>/);
assert.ok(!body.XmlData.includes("<Invoices>")); assert.ok(!body.XmlData.includes("<Inv>"));
assert.match(body.XmlData, /<AdjustReplaceReasonCode>13<\/AdjustReplaceReasonCode>/);
assert.ok(!body.XmlData.includes("<ProcessInvNote>"));
assert.ok(!invoiceRequestView(body.XmlData, [invoice], ["single"]).includes("<ProcessInvNote>"));
assert.ok(!Object.hasOwn(body, "Attachment"));
assert.ok(!Object.hasOwn(body, "CreateDocument"));
const staleStore = { ...invoice, storeCode: "OLD-STORE", storeName: "Old store" };
for (const xml of [buildReplacementBody(staleStore, "single", options).XmlData, invoiceRequestView(body.XmlData, [invoice], ["single"])]) {
  assert.ok(!xml.includes("<StoreCode>"));
  assert.ok(!xml.includes("<StoreName>"));
}
options.originalDate = "2026-11-01";
options.deleteIkey = true;
body = buildReplacementBody(invoice, "single", options);
assert.ok(!Object.hasOwn(body, "DeleteIkey")); assert.ok(!JSON.stringify(body).includes("OrigDate")); assert.ok(!JSON.stringify(body).includes("2026-11-01"));
options.createDocument = true; options.attachment = "reference-file";
body = buildReplacementBody(invoice, "single", options);
assert.equal(body.CreateDocument, true); assert.equal(body.DeleteIkey, true); assert.equal(body.Attachment, "reference-file");
assert.ok(Object.hasOwn(replacementSample(invoice, options).Data, "KeyDocumentStatus"));
options.createDocument = false;
assert.ok(!Object.hasOwn(replacementSample(invoice, options).Data, "KeyDocumentStatus"));
options.invNo = "abc"; assert.ok(replacementIssues(invoice, "single", options).some(issue => issue.field === "invNo"));
options.invNo = "15"; assert.match(buildReplacementBody(invoice, "single", options).XmlData, /<InvNo>15<\/InvNo>/);
assert.ok(replacementWarnings(invoice, "single", options).some(issue => issue.message.includes("412")));
for (const reason of ["1", "2", "3", "9", "10", "12", "15", "41", "42", "43", "44", "45", "46", "999", "abc"]) {
  options.reasonCode = reason; assert.ok(replacementIssues(invoice, "single", options).some(issue => issue.field === "reasonCode"));
}
assert.equal(ADJUST_REPLACE_REASONS.length, 14);
assert.equal(AVAILABLE_ADJUST_REPLACE_REASONS.length, 8);
for (const reason of ["", "0", ...AVAILABLE_ADJUST_REPLACE_REASONS.map(row => row.code)]) {
  options.reasonCode = reason; assert.ok(!replacementIssues(invoice, "single", options).some(issue => issue.field === "reasonCode"));
  if (reason && reason !== "0") assert.match(buildReplacementBody(invoice, "single", options).XmlData, new RegExp(`<AdjustReplaceReasonCode>${reason}</AdjustReplaceReasonCode>`));
}
options.originalIkey = ""; assert.ok(replacementIssues(invoice, "single", options).some(issue => issue.field === "originalIkey"));
options.originalIkey = invoice.ikey; assert.ok(replacementIssues(invoice, "single", options).some(issue => issue.field === "ikey"));
options.external = true; options.invNo = ""; options.related = { pattern: "01GTKT0/001", serial: "AA/26E", no: "123", date: "2026-12-01", type: "3" };
assert.equal(replacementIssues(invoice, "single", options).length, 0);
body = buildReplacementBody(invoice, "single", options);
assert.ok(!Object.hasOwn(body, "Ikey")); assert.equal(body.RelatedInvoice.No, 123); assert.equal(body.RelatedInvoice.ArisingDate, "01/12/2026");
options.invNo = "15";
assert.ok(replacementIssues(invoice, "single", options).some(issue => issue.field === "invNo"));
assert.ok(replacementDateIssues("2026-11-30", options).some(issue => issue.field === "date"));
options.invNo = "";
assert.equal(replacementDateIssues("2026-11-30", options).length, 0); // No direct new-vs-original date restriction without InvNo.
options.related.pattern = "1C26TAA"; assert.ok(replacementIssues(invoice, "single", options).some(issue => issue.field === "related.serial"));
options.related.serial = ""; options.related.date = "2026-02-31";
assert.ok(replacementIssues(invoice, "single", options).some(issue => issue.field === "related.date"));
({ invoice, options } = fresh()); invoice.sendDefaultVatRate = false;
invoice.products.push({ ...invoice.products[0], vat: 5 });
body = buildReplacementBody(invoice, "multi", options);
assert.match(body.XmlData, /<VATRate>10<\/VATRate>/); assert.match(body.XmlData, /<VATRate>5<\/VATRate>/);
invoice.vatRate = 8; invoice.products.forEach(row => row.vat = 8); options.originalDate = "2027-01-01";
assert.ok(replacementWarnings(invoice, "single", options).some(issue => issue.field === "originalDate" && issue.message.includes("CheckVAT8")));
options.originalDate = "2026-12-01"; invoice.date = "2027-01-01";
assert.ok(!replacementWarnings(invoice, "single", options).some(issue => issue.message.includes("CheckVAT8")));
invoice.products = []; assert.ok(replacementIssues(invoice, "single", options).some(issue => issue.field === "products"));
console.log("PASS: ReplaceInv single root, old/new keys, parameters, related invoice, reason codes, InvNo, document flags, multi VAT, original-date VAT8 and empty products. No network or signing.");
