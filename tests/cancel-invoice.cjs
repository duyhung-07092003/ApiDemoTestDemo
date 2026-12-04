const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const ts = require("typescript");

const cache = new Map();
function load(file) {
  file = path.resolve(file);
  if (cache.has(file)) return cache.get(file);
  const module = { exports: {} };
  const code = ts.transpileModule(fs.readFileSync(file, "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  const localRequire = (name) => name.startsWith(".")
    ? load(path.resolve(path.dirname(file), name) + ".ts")
    : require(name);
  vm.runInNewContext(code, { module, exports: module.exports, require: localRequire });
  cache.set(file, module.exports);
  return module.exports;
}

const {
  initialCancelInvoice,
  buildCancelInvoiceBody,
  cancelInvoiceIssues,
  cancelInvoiceWarnings,
  cancelInvoiceOutcome,
} = load("lib/softdreams/cancel-invoice.ts");

assert.equal(JSON.stringify(buildCancelInvoiceBody(initialCancelInvoice)), '{"Ikey":"INV-0001"}');
assert.equal(cancelInvoiceIssues({ ...initialCancelInvoice, ikey: " \t " })[0].message, "Ikey không được bỏ trống");
const input = { ikey: " INV-0002 ", pattern: " 1C26TAA " };
assert.equal(JSON.stringify(buildCancelInvoiceBody(input)), '{"Ikey":"INV-0002","Pattern":"1C26TAA"}');
assert.equal(cancelInvoiceIssues(input).length, 0);
assert.equal(cancelInvoiceWarnings(input).length, 0);
assert.equal(cancelInvoiceWarnings({ ...input, pattern: "" }).length, 0);
assert.equal(cancelInvoiceWarnings({ ...input, pattern: "bad" }).length, 1);
assert.equal(cancelInvoiceOutcome('{"Status":2,"Message":"Ok"}'), "cancelled");
assert.equal(cancelInvoiceOutcome('{"Status":2,"Data":{"KeyInvoiceNo":{"NEW-KEY":"123"}}}'), "replaced");
assert.equal(cancelInvoiceOutcome('{"Status":4,"Message":"Blocked"}'), "unknown");
console.log("PASS: cancelInvoice JSON body, validation, and direct-cancel versus replacement outcomes.");
