const assert = require("node:assert/strict");
const fs = require("node:fs");
const ts = require("typescript");
const vm = require("node:vm");
const moduleData = { exports: {} };
const code = ts.transpileModule(fs.readFileSync("lib/softdreams/invoice-strips.ts", "utf8"), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText;
vm.runInNewContext(code, { module: moduleData, exports: moduleData.exports });
const {
  stripDocumentType, stripYear, stripIsInUse, stripStatusLabel, stripVatMode,
  stripKey, stripFormIssue, stripRangeCounts, filterStripsByStatus, templateVatMode, SPECIAL_INVOICE_TYPES,
} = moduleData.exports;

const strip = {
  pattern: "1C25TAA", serial: "", status: 2, invoiceType: 0, specialInvoice: 0,
  registerID: 10, publishID: 20, fromNo: 1, toNo: 100, currentNo: 100,
  currentUsed: 100, quantity: 100, startDate: "2025-01-01T00:00:00",
  isCashRegisterInv: null, cashRegisterTaxAuthorityCode: "   ", userNames: null,
  comId: 0, config: null,
};
for (const [pattern, expected] of [
  ["2C25TAA", "invoice"], ["03/TNCN", "pit"], ["CTT56/007", "pit"],
  ["03XKNB0/001", "outstock"], ["04HGDL0/001", "outstock"], ["6C26NAA", "outstock"],
  ["CTT50/001", "receipt"], ["EBL26", "receipt"], ["C45-BB", "receipt"],
]) assert.equal(stripDocumentType({ pattern }), expected, pattern);
assert.equal(stripYear("2C25TAA"), 2025);
assert.equal(stripYear("6K26NAA"), 2026);
assert.equal(stripYear("03/TNCN"), null);
assert.equal(stripYear("CTT56/007"), null);
assert.equal(stripIsInUse(strip), true); // status 2 remains status 2 even at toNo.
assert.equal(stripIsInUse({ ...strip, status: 3 }), false);
assert.match(stripStatusLabel(1), /Chưa sử dụng/);
assert.match(stripStatusLabel(3), /hủy/);
assert.equal(stripVatMode({ invoiceType: null }), null);
assert.equal(stripVatMode({ invoiceType: 0 }), "single");
assert.equal(stripVatMode({ invoiceType: 1 }), "multi");
assert.equal(stripFormIssue(strip), null);
assert.ok(stripFormIssue({ ...strip, pattern: "03/TNCN", invoiceType: null }));
assert.equal(stripFormIssue({ ...strip, invoiceType: null }), null);
assert.equal(templateVatMode("SingleVAT78"), "single");
assert.equal(templateVatMode("MultiVATBasic78_pos"), "multi");
assert.equal(templateVatMode("MultiVatFull78_exchangerate"), "multi");
assert.equal(templateVatMode(null), null);
assert.equal(stripFormIssue({ ...strip, specialInvoice: 4 }), null);
for (const pattern of ["2C26TAA", "3C26TAA", "5K26TTT"]) {
  assert.equal(stripFormIssue({ ...strip, pattern }), null);
}
assert.notEqual(stripKey(strip), stripKey({ ...strip, publishID: 21 }));
assert.notEqual(stripKey(strip), stripKey({ ...strip, fromNo: 101, toNo: 200 }));
const counts = stripRangeCounts([
  strip, { ...strip, status: 3 }, { ...strip, specialInvoice: 4 },
  { ...strip, pattern: "03/TNCN", invoiceType: null },
], "invoice");
assert.equal(counts[0], 2); // Includes expired/cancelled rows from the API.
assert.equal(counts[4], 1);
assert.ok(SPECIAL_INVOICE_TYPES.some((item) => item.value === "4"));
assert.equal(stripRangeCounts([strip], "pit")[0], undefined);
const statuses = [0, 1, 2, 3].map((status) => ({ ...strip, status }));
assert.equal(filterStripsByStatus(statuses).length, 1);
assert.equal(filterStripsByStatus(statuses)[0].status, 2);
assert.equal(filterStripsByStatus(statuses, true).length, 4);
assert.equal(stripRangeCounts(filterStripsByStatus(statuses), "invoice")[0], 1);
assert.equal(stripRangeCounts(filterStripsByStatus(statuses, true), "invoice")[0], 4);
console.log("PASS: source-based document types, status, nullable VAT mode, strip identity, category counts, and unsupported form guards.");
