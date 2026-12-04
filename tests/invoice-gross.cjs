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
const { initialInvoice, VAT_RATES } = load("lib/softdreams/invoice.ts");
const { GROSS_XML_TAGS, invoiceGrossFields } = load("lib/softdreams/invoice-gross.ts");
const { buildHtmlInvoiceBatch: build, toHtmlVatInvoice: normalize } = load("lib/softdreams/html-invoice.ts");
const { issueBody } = load("lib/softdreams/import-and-issue.ts");
const { buildReplacementBody, initialReplacement } = load("lib/softdreams/replacement-invoice.ts");
const { buildAdjustmentBody } = load("lib/softdreams/adjustment-invoice.ts");
const { invoiceRequestView } = load("lib/softdreams/invoice-request-view.ts");
const { invoiceFieldExplanation } = load("lib/softdreams/invoice-field-explanation.ts");
const fresh = () => structuredClone(initialInvoice);
const line = (vat, total = "100.123456", tax = "7.234567", amount = "111.345678", feature = "1") => ({ ...fresh().products[0], vat, vatRateOther: vat === -3 ? "7.25" : "", feature, totalOverride: total, vatAmountOverride: tax, amountOverride: amount });
const fields = (invoice, mode) => Object.fromEntries(invoiceGrossFields(normalize(invoice, mode), mode));
const tag = (xml, name) => xml.match(new RegExp(`<${name}>([^<]*)</${name}>`))?.[1];
const coreGross = ["GrossValue", "GrossValue0", "GrossValue5", "GrossValue10", "GrossValueNDeclared", "GrossValueContractor", "VatAmount0", "VatAmount5", "VatAmount10", "VatAmountNDeclared", "VatAmountContractor"];
const coreAmounts = ["Amount0", "Amount5", "Amount10", "AmountNDeclared", "AmountOther"];
const ktpvdc = { ...fresh(), vatRate: -6 };
assert.equal(invoiceFieldExplanation(ktpvdc, { scope: "invoice", tag: "AmountInWords" }, "single"), null);
for (const [tag, grossTag] of [["Total", "GrossKTPVDC"], ["VATAmount", "VatAmountKTPVDC"], ["Amount", "AmountKTPVDC"]]) {
  assert.match(invoiceFieldExplanation(ktpvdc, { scope: "invoice", tag }, "single").formula, new RegExp(grossTag));
}

for (const [rate] of VAT_RATES) {
  const row = { ...fresh(), vatRate: rate, vatRateOther: rate === -3 ? "7.25" : "", products: [line(rate)], totalOverride: "200.123456", vatAmountOverride: "19.234567", amountOverride: "222.345678" };
  const names = GROSS_XML_TAGS[rate];
  for (const mode of ["single", "multi"]) {
    const result = fields(row, mode);
    assert.equal(result[names[0]], mode === "single" ? 200.123456 : 100.123456, `${rate}/${mode}: Gross`);
    assert.equal(result[names[1]], mode === "single" ? rate === 0 ? 0 : 19.234567 : 7.234567, `${rate}/${mode}: VAT`);
    assert.equal(result[names[2]], mode === "single" ? 222.345678 : 111.345678, `${rate}/${mode}: preserve Amount`);
    if ([-1, 0, 5, 10, -2, -3].includes(rate)) coreGross.forEach(name => assert.ok(name in result));
    if ([0, 5, 10, -2, -3].includes(rate)) coreAmounts.forEach(name => assert.ok(name in result));
    if ([8, -5, -6, -7].includes(rate)) assert.equal(Object.keys(result).length, 3);
    const xml = build([row], [mode]);
    names.forEach(name => assert.equal(Number(tag(xml, name)), result[name]));
    assert.ok(!xml.includes("<AmountContractor>"));
    assert.ok(!xml.includes("<VATAmountKTPVDC>"));
    assert.ok(!xml.includes("<VATAmountKTGTT>"));
    assert.deepEqual(fields(normalize(row, mode), mode), result, "Repeated normalization must not alter Gross");
  }
}

const row = fresh();
row.products = [line(10, "100", "10", "119"), line(10, "20", "2", "25", "3"), line(10, "500", "50", "550", "2"), line(10, "600", "60", "660", "4"), line(8, "50", "4", "59"), line(-3, "10", "1", "13"), line(-3, "20", "2", "27")];
const multi = fields(row, "multi");
assert.equal(multi.GrossValue10, 80);
assert.equal(multi.VatAmount10, 8);
assert.equal(multi.Amount10, 94); // Sum Amounts, not Gross + VAT.
assert.equal(multi.Amount8, 59);
assert.equal(multi.GrossValueContractor, 30);
assert.equal(multi.VatAmountContractor, 3);
assert.equal(multi.AmountOther, 40);
assert.equal(multi.GrossValue5, 0);
const single = fields(row, "single");
assert.equal(single.GrossValue10, 160); // Entire invoice belongs to its general rate.
assert.ok(!("GrossValue8" in single));

row.products = [line(10, "0.1", "0.01", "0.12"), line(10, "0.2", "0.02", "0.23")];
assert.equal(fields(row, "multi").GrossValue10, 0.3);
assert.equal(fields(row, "multi").Amount10, 0.35);
row.products = [line(10, "-100", "-10", "-115")];
assert.equal(fields(row, "multi").Amount10, -115);
row.products = [{ ...line(10), omitVatRate: true, omitVatAmount: true }];
assert.equal(fields(row, "multi").VatAmount0, 0); // Feature line without its rate resolves to 0%.
assert.equal(fields(row, "multi").GrossValue0, 100.123456);

row.products = [line(-6, "100", "17", "121"), line(-7, "200", "19", "227")];
const expected = fields(row, "multi");
const options = { ...structuredClone(initialReplacement), originalIkey: "old-invoice" };
const bodies = [
  { XmlData: build([row], ["multi"]) },
  issueBody([{ ...row, issueInvNo: "" }], ["multi"], true),
  buildReplacementBody(row, "multi", options),
  buildAdjustmentBody(row, "multi", options),
];
for (const body of bodies) for (const [name, amount] of Object.entries(expected)) assert.equal(Number(tag(body.XmlData, name)), amount);
const other = { ...fresh(), products: [line(8)] };
const batch = build([row, other], ["multi", "multi"]).split("    <Invoice>").slice(1);
assert.equal(tag(batch[0], "VatAmountKTPVDC"), "17");
assert.equal(tag(batch[1], "VatAmountKTPVDC"), undefined);
assert.equal(tag(batch[1], "Amount8"), "111.345678");
console.log("PASS: all 10 Gross mappings, complete XML bundles, general/separate tax, manual Amounts, decimal precision, discounts, normalization, batches, and all four API bodies.");

const empty = fresh();
empty.products[0].unit = "";
const wire = build([empty], ["single"]);
let view = invoiceRequestView(wire, [empty], ["single"]);
assert.match(view, /<ProdUnit><\/ProdUnit>/);
assert.match(view, /<CusAddress><\/CusAddress>/);
assert.match(view, /<GrossValue10>100000<\/GrossValue10>/);
assert.ok(!view.includes("<GrossValue5>"));
assert.ok(!view.includes("<AmountOther>"));
assert.ok(!view.includes("<CusIdentification>"));
assert.ok(!view.includes("<LocationCode>"));
empty.showExtraBuyer = true;
empty.showBusinessLocation = true;
view = invoiceRequestView(wire, [empty], ["single"]);
for (const name of ["CusIdentification", "CusPhone", "LocationCode", "LocationName", "LocationAddress"]) assert.ok(view.includes(`<${name}></${name}>`));
for (const name of ["ProvinceCode", "ProvinceName", "CommuneCode", "CommuneName"]) assert.ok(!view.includes(`<${name}>`));
empty.provinceCode = "01"; empty.provinceName = "Thành phố Hà Nội";
empty.communeCode = "00004"; empty.communeName = "Phường Ba Đình";
const normalWithStaleLocation = [
  build([empty], ["single"]),
  issueBody([{ ...empty, issueInvNo: "" }], ["single"], true).XmlData,
  buildReplacementBody(empty, "single", options).XmlData,
  buildAdjustmentBody(empty, "single", options).XmlData,
];
for (const xml of normalWithStaleLocation) for (const name of ["ProvinceCode", "ProvinceName", "CommuneCode", "CommuneName"]) {
  assert.ok(!xml.includes(`<${name}>`));
  assert.ok(!invoiceRequestView(xml, [empty], ["single"]).includes(`<${name}>`));
}
empty.provinceCode = ""; empty.provinceName = ""; empty.communeCode = ""; empty.communeName = "";
empty.specialInvoice = "2";
view = invoiceRequestView(wire, [empty], ["single"]);
for (const name of ["ProvinceCode", "ProvinceName", "CommuneCode", "CommuneName"]) assert.ok(view.includes(`<${name}></${name}>`));
empty.specialInvoice = "0";
empty.showExtraBuyer = false;
empty.showBusinessLocation = false;
view = invoiceRequestView(wire, [empty], ["single"]);
assert.ok(!view.includes("<CusIdentification>"));
assert.ok(!view.includes("<LocationCode>"));
assert.equal(build([empty], ["single"]), wire); // Viewer flags must not alter wire XML.
for (const body of [buildReplacementBody(empty, "single", options), buildAdjustmentBody(empty, "single", options), issueBody([{ ...empty, issueInvNo: "" }], ["single"], true)]) {
  const display = invoiceRequestView(body.XmlData, [empty], ["single"]);
  assert.match(display, /<ProdUnit><\/ProdUnit>/);
  assert.ok(!display.includes("<GrossValue5>"));
}
const viewBatch = invoiceRequestView(build([row, other], ["multi", "multi"]), [row, other], ["multi", "multi"]).split("    <Invoice>").slice(1);
assert.ok(viewBatch[0].includes("<GrossKTPVDC>"));
assert.ok(!viewBatch[0].includes("<GrossValue8>"));
assert.ok(viewBatch[1].includes("<GrossValue8>"));
assert.ok(!viewBatch[1].includes("<GrossKTPVDC>"));
console.log("PASS: request view uses active Gross groups, shows empty inputs and checked sections, and preserves wire XML across all invoice APIs.");
