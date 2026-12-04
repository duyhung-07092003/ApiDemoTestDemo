const assert = require("node:assert/strict");
const fs = require("node:fs"), path = require("node:path"), vm = require("node:vm"), ts = require("typescript");
const cache = new Map();
let upstream;
function load(file) {
  file = path.resolve(file);
  if (cache.has(file)) return cache.get(file);
  const module = { exports: {} };
  cache.set(file, module.exports);
  const code = ts.transpileModule(fs.readFileSync(file, "utf8"), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
  const localRequire = (name) => name === "server-only" ? {} : name.startsWith("node:") ? require(name) : load(name.startsWith("@/") ? name.slice(2) + ".ts" : path.resolve(path.dirname(file), name + ".ts"));
  vm.runInNewContext(code, { module, exports: module.exports, require: localRequire, structuredClone, Buffer, URL, Headers, Request, Response, AbortController, performance, setTimeout, clearTimeout, process: { env: { SOFTDREAMS_BASE_URL: "https://tenant.example", SOFTDREAMS_USERNAME: "api", SOFTDREAMS_PASSWORD: "fake-password" } }, fetch: (...args) => upstream(...args) });
  return module.exports;
}
const { initialInvoice } = load("lib/softdreams/invoice.ts");
const { buildHtmlInvoiceBatch: build, toHtmlVatInvoice: normalize, htmlFormWarnings, htmlFormIssues } = load("lib/softdreams/html-invoice.ts");
const { effectiveVatProduct, changeInvoiceVat, syncProductTotals, syncVatForm, switchVatForm } = load("lib/softdreams/vat-form.ts");
const { recalculateMultiVatProduct, multiVatGrossGroups } = load("lib/softdreams/multi-vat.ts");
const { validateInvoice } = load("lib/softdreams/validate.ts");
const fresh = () => ({ ...structuredClone(initialInvoice), pattern: "1C26TAA", date: "2026-12-01", ikey: "vat-test" });
const product = (total, vat, feature = "1", other = "") => recalculateMultiVatProduct({ ...structuredClone(initialInvoice.products[0]), name: "Test", feature, vat, vatRateOther: other, totalOverride: String(total), vatAmountOverride: "", amountOverride: "" }, "VND");
async function main() {
  let row = fresh(); row.products = [product(100000, 10)];
  const inheritedZeroTax = fresh();
  inheritedZeroTax.products = [{ ...product(100000, 10, ""), vatAmountOverride: "0" }];
  assert.equal(effectiveVatProduct(inheritedZeroTax, inheritedZeroTax.products[0], "single").vatAmountOverride, "10000");
  inheritedZeroTax.products[0].feature = "1";
  assert.equal(effectiveVatProduct(inheritedZeroTax, inheritedZeroTax.products[0], "single").vatAmountOverride, "0");
  const negativeGoods = fresh();
  negativeGoods.products = [{ ...product(100, 10), totalOverride: "-100", vatAmountOverride: "-10", amountOverride: "-110" }];
  assert.equal(multiVatGrossGroups(negativeGoods).find(group => group.rate === 10).total, -100);
  let xml = build([row], ["single"]);
  assert.match(xml.split("</Product>")[0], /<VATRate>10<\/VATRate>/); // Feature 1 must send its own rate.
  row.products[0].feature = "";
  assert.ok(!build([row], ["single"]).split("</Product>")[0].includes("<VATRate>"));
  row.products[0].feature = "1"; row.products[0].omitVatRate = true;
  assert.equal(normalize(row, "single").products[0].vat, 0);
  assert.ok(htmlFormWarnings(row, "single").some((warning) => warning.message.includes("0%")));
  row.products = [product(100000, 10)]; row.products[0].omitVatAmount = true;
  assert.equal(normalize(row, "multi").products[0].vatAmountOverride, "0");
  assert.ok(!build([row], ["multi"]).split("</Product>")[0].includes("<VATAmount>"));
  row.products[0].feature = ""; row.products[0].omitVatRate = true;
  assert.equal(effectiveVatProduct(row, row.products[0], "single").vatAmountOverride, "10000");
  row.vatRate = -3; row.vatRateOther = "3.5";
  assert.equal(effectiveVatProduct(row, row.products[0], "single").vatAmountOverride, "0"); // -3 is never auto-calculated by API.
  assert.ok(htmlFormIssues(row, "multi").length > 0); // No invoice fallback and no line VAT.
  row.sendDefaultVatRate = true;
  assert.equal(htmlFormIssues(row, "multi").length, 0);
  row = fresh(); row.products = [product(35000, 10, "")]; row.products[0].omitTotal = true; row.products[0].amountOverride = "50000";
  assert.equal(effectiveVatProduct(row, row.products[0], "single").totalOverride, "50000");
  assert.ok(!build([row], ["single"]).split("</Product>")[0].includes("<Total>"));
  row = fresh(); row.products = [product(100000, 10), product(200000, 5), product(50000, -1)];
  row = syncVatForm(row, "multi");
  assert.equal(row.totalOverride, "350000"); assert.equal(row.vatAmountOverride, "20000"); assert.equal(row.amountOverride, "370000");
  assert.ok(!build([row], ["multi"]).split("</Products>")[1].includes("<VATRate>"));
  const gross = multiVatGrossGroups(row);
  assert.equal(gross.length, 10); assert.equal(gross.find((g) => g.rate === 10).total, 100000);
  row.products.push(product(20000, 10, "3")); row = syncVatForm(row, "multi");
  assert.equal(multiVatGrossGroups(row).find((g) => g.rate === 10).total, 80000);
  const implicitDiscount = product(20000, 10, ""); implicitDiscount.amountOverride = "-22000";
  assert.equal(multiVatGrossGroups({ ...row, products: [product(100000, 10), implicitDiscount] }).find((g) => g.rate === 10).total, 80000);
  row.products = [product(10000, -3, "1", "3.5"), product(10000, -3, "1", "7")];
  assert.equal(multiVatGrossGroups(row).find((g) => g.rate === -3).otherRates.length, 2);
  row = fresh(); row.products = [product(1000, -5), product(500, 10)];
  assert.throws(() => validateInvoice(normalize(row, "multi")), /CTTC/);
  row.products[1] = product(500, -5);
  assert.doesNotThrow(() => validateInvoice(normalize(row, "multi")));
  assert.match(build([row], ["multi"]).split("</Products>")[1], /<VATRate>-5<\/VATRate>/);
  for (const vat of [-6, -7]) {
    const line = { ...product(1000, vat), vatAmountOverride: "17" };
    assert.equal(recalculateMultiVatProduct(line, "VND").vatAmountOverride, "17");
    assert.equal(recalculateMultiVatProduct(line, "VND", true).vatAmountOverride, "0");
  }
  row = fresh(); row.vatRate = -6;
  const specialA = { ...product(100, -6), vatAmountOverride: "7", amountOverride: "109" };
  const specialB = { ...product(200, -6), vatAmountOverride: "11", amountOverride: "214" };
  row = syncProductTotals(row, [specialA, specialB]);
  assert.equal(row.totalOverride, "300");
  assert.equal(row.vatAmountOverride, "18");
  assert.equal(row.amountOverride, "323");
  assert.equal(multiVatGrossGroups(row).find((group) => group.rate === -6).amount, 323);
  row = syncProductTotals(row, [{ ...specialA, totalOverride: "150", amountOverride: "159" }, specialB]);
  assert.equal(row.totalOverride, "350");
  assert.equal(row.vatAmountOverride, "18");
  assert.equal(row.amountOverride, "373");
  row = fresh(); row.products = [product(333, 10)];
  assert.equal(changeInvoiceVat(row, 10).vatAmountOverride, "33");
  assert.equal(changeInvoiceVat({ ...row, currency: "USD" }, 10).vatAmountOverride, "33.3");
  for (const [rate, expected] of [[0, 0], [5, 5000], [8, 8000], [10, 10000], [-1, 0], [-2, 0], [-3, 7250], [-5, 0], [-6, 0], [-7, 0]]) {
    const sample = fresh(); sample.products = [product(100000, 10)];
    assert.equal(Number(changeInvoiceVat(sample, rate, rate === -3 ? "7.25" : "").vatAmountOverride), expected);
  }
  row.amountInWordsEdited = true; row.amountInWords = "Manual words";
  assert.equal(changeInvoiceVat(row, 5).amountInWords, "Manual words");
  assert.equal(switchVatForm(row, "multi").amountInWords, "Manual words");
  row = fresh(); row.products = [product(10000, 10, ""), product(10000, 5)];
  row = switchVatForm(row, "single");
  assert.equal(row.products[1].vat, 5); // Preserve a Feature line's rate.
  assert.ok(htmlFormWarnings(row, "single").some((warning) => warning.field === "products[1].vat"));
  row.amountOverride = "123";
  assert.equal(htmlFormIssues(row, "single").length, 0);
  assert.ok(htmlFormWarnings(row, "single").length);
  row.products[0].code = "SKU"; row.products[0].unit = "box";
  xml = build([row], ["single"]);
  assert.match(xml, /<Code>SKU<\/Code>/); assert.match(xml, /<ProdUnit>box<\/ProdUnit>/);
  assert.match(xml, /<GrossValue10>/);
  assert.match(xml, /<AmountOther>0<\/AmountOther>/); // Complete core Amount bundle.
  let calls = 0;
  upstream = async (url, options) => { calls++; assert.equal(url, "https://tenant.example/api/publish/importInvoice"); const sentXml = JSON.parse(options.body).XmlData; assert.match(sentXml, /<VATRate>5<\/VATRate>/); assert.match(sentXml, /<GrossValue10>20000<\/GrossValue10>/); assert.match(sentXml, /<Amount10>123<\/Amount10>/); return Response.json({ Status: 2, ErrorCode: 0 }); };
  const { POST } = load("app/api/invoice-drafts/route.ts");
  const response = await POST(new Request("http://localhost/api/invoice-drafts", { method: "POST", headers: { origin: "http://localhost", "Content-Type": "application/json" }, body: JSON.stringify({ form: "html-vat", invoices: [normalize(row, "single")], modes: ["single"] }) }));
  assert.equal(response.status, 200); assert.equal(calls, 1); assert.equal((await response.json()).ok, true);
  console.log("PASS: A/B VAT XML, Feature inheritance, missing tax warnings, Total fallback, all 10 Gross groups, discounts, CTTC, negative tax preservation, currency rounding, manual words, mode switching, and non-blocking totals through the route. No external requests.");
}
main().catch((error) => { console.error(error); process.exitCode = 1; });
