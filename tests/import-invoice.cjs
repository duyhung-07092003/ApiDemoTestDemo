const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
const ts = require("typescript");
const path = require("node:path");
const cache = new Map();
let upstreamFetch;
const testEnv = {
  SOFTDREAMS_BASE_URL: "https://test7802.softdreams.vn",
  SOFTDREAMS_USERNAME: "test-user",
  SOFTDREAMS_PASSWORD: "test-password",
};
function load(file) {
  file = path.resolve(file);
  if (cache.has(file)) return cache.get(file);
  const module = { exports: {} };
  cache.set(file, module.exports);
  const code = ts.transpileModule(fs.readFileSync(file, "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  const localRequire = (name) => name === "server-only" ? {} : name.startsWith("node:") ? require(name) : load(name.startsWith("@/") ? name.slice(2) + ".ts" : path.resolve(path.dirname(file), name + ".ts"));
  vm.runInNewContext(code, { module, exports: module.exports, require: localRequire, process: { env: testEnv }, Buffer, URL, Headers, Request, Response, AbortController, structuredClone, performance, setTimeout, clearTimeout, fetch: (...args) => upstreamFetch(...args) }, { filename: file });
  return module.exports;
}
async function main() {
  // Fixtures kiểm tra quy tắc nghiệp vụ DOM; phân tích cú pháp XML do DOMParser của browser đảm nhiệm.
  const { validateXmlDocument } = load("lib/softdreams/validate-xml.ts");
  const element = (tagName, content = []) => ({
    tagName, namespaceURI: null,
    children: Array.isArray(content) ? content : [],
    textContent: typeof content === "string" ? content : "",
  });
  const field = (tag, value) => element(tag, String(value));
  const product = () => element("Product", [
    field("ProdName", "Dịch vụ"), field("Feature", "1"), field("ProdQuantity", 1),
    field("ProdPrice", 100), field("VATRate", 10), field("Total", 100), field("VATAmount", 10), field("Amount", 110),
  ]);
  const fixtureInvoice = () => element("Invoice", [
    field("Ikey", "one"), field("PaymentMethod", "TM/CK"), field("ArisingDate", "19/11/2026"),
    field("CusName", "Khách hàng"), field("CurrencyUnit", "VND"), field("AmountInWords", "Một trăm mười đồng"),
    element("Products", [product()]), field("VATRate", 10),
    field("Total", 100), field("VATAmount", 10), field("Amount", 110),
  ]);
  const fixtureDocument = (invoices) => ({ documentElement: element("Invoices", invoices.map((invoice) => element("Inv", [invoice]))) });
  const noConditions = { household: false, businessCustomer: false, specialGoods: false };
  assert.equal(validateXmlDocument(fixtureDocument([fixtureInvoice()]), noConditions).issues.length, 0);
  const reportFor = (invoice, context = {}) => validateXmlDocument(fixtureDocument([invoice]), { ...noConditions, ...context });
  const setField = (node, tag, value) => {
    node.children = node.children.filter(child => child.tagName !== tag);
    if (value !== undefined) node.children.push(field(tag, value));
  };
  const lineOf = invoice => invoice.children.find(child => child.tagName === "Products").children[0];
  const firstMode = fixtureInvoice(), secondMode = fixtureInvoice();
  setField(secondMode, "Ikey", "two");
  setField(lineOf(firstMode), "Feature", undefined);
  setField(lineOf(secondMode), "Feature", undefined);
  setField(lineOf(firstMode), "VATRate", undefined);
  setField(lineOf(secondMode), "VATRate", undefined);
  const mixedModeReport = validateXmlDocument(fixtureDocument([firstMode, secondMode]), { ...noConditions, vatModes: ["single", "multi"] });
  assert.ok(!mixedModeReport.issues.some(issue => issue.path.includes("Inv[1]/Invoice/Products/Product[1]/VATRate") && issue.message.includes("nhiều thuế")));
  assert.ok(mixedModeReport.issues.some(issue => issue.path.includes("Inv[2]/Invoice/Products/Product[1]/VATRate") && issue.message.includes("nhiều thuế")));
  let sample = fixtureInvoice();
  setField(lineOf(sample), "No", "1.5");
  assert.ok(reportFor(sample).issues.some(issue => issue.path.endsWith("/No") && issue.level === "error"));
  setField(lineOf(sample), "No", "10000");
  assert.ok(reportFor(sample).issues.some(issue => issue.path.endsWith("/No") && issue.level === "error"));
  setField(sample, "InvNo", "1e2");
  assert.ok(reportFor(sample).issues.some(issue => issue.path.endsWith("/InvNo") && issue.level === "error"));
  sample = fixtureInvoice();
  setField(lineOf(sample), "Total", "1e2"); setField(sample, "Total", "1e2");
  assert.equal(reportFor(sample).issues.filter(issue => issue.level === "error").length, 0);
  sample.children.push(element("InvoiceFees", [element("InvoiceFee", [field("Name", "Phí"), field("Amount", "not-a-number")])]));
  assert.ok(reportFor(sample).issues.some(issue => issue.path.includes("InvoiceFee[1]/Amount") && issue.level === "error"));
  sample = fixtureInvoice(); setField(sample, "VATAmount", "");
  assert.ok(reportFor(sample).issues.some(issue => issue.path.endsWith("/VATAmount") && issue.level === "error"));
  sample = fixtureInvoice(); setField(sample, "VATRate", undefined);
  assert.equal(reportFor(sample).issues.filter(issue => issue.level === "error").length, 0); // Own line VAT works in either web mode.
  setField(lineOf(sample), "VATRate", undefined);
  assert.equal(reportFor(sample).issues.filter(issue => issue.level === "error").length, 0); // Feature => 0%, not missing invoice VAT.
  assert.ok(reportFor(sample).issues.some(issue => issue.path.endsWith("/VATRate") && issue.level === "warning"));
  sample = fixtureInvoice(); setField(lineOf(sample), "Extra", "raw text");
  assert.ok(reportFor(sample).issues.some(issue => issue.path.endsWith("/Extra") && issue.level === "error"));
  setField(lineOf(sample), "No", "1");
  assert.ok(!reportFor(sample).issues.some(issue => issue.path.endsWith("/Extra") && issue.level === "error"));
  sample = fixtureInvoice(); setField(sample, "GrossKTPVDC", "0"); setField(sample, "VatAmountKTPVDC", "0"); setField(sample, "AmountKTPVDC", "0");
  assert.equal(reportFor(sample).issues.filter(issue => issue.level === "error").length, 0);
  setField(sample, "VatAmountKTPVDC", "");
  assert.ok(reportFor(sample).issues.some(issue => issue.path.endsWith("/VatAmountKTPVDC") && issue.level === "error"));
  setField(sample, "VatAmountKTPVDC", undefined); setField(sample, "VATAmountKTPVDC", "0");
  assert.ok(reportFor(sample).issues.some(issue => issue.path.endsWith("/VATAmountKTPVDC") && issue.level === "error"));
  sample = fixtureInvoice(); setField(sample, "GrossValue10", "100"); setField(sample, "VatAmount10", "10"); setField(sample, "Amount10", "110");
  assert.equal(reportFor(sample).issues.filter(issue => issue.message.includes("Gross chưa đủ nhóm")).length, 2);
  const { invoiceGrossFields } = load("lib/softdreams/invoice-gross.ts");
  const { initialInvoice: grossFixture } = load("lib/softdreams/invoice.ts");
  for (const [name, amount] of invoiceGrossFields(grossFixture, "single")) setField(sample, name, amount);
  assert.ok(!reportFor(sample).issues.some(issue => issue.message.includes("Gross chưa đủ nhóm")));
  sample = fixtureInvoice(); setField(sample, "ArisingDate", "01/01/2027"); setField(lineOf(sample), "VATRate", "8");
  assert.ok(reportFor(sample, { pattern: "1C27TAA" }).issues.some(issue => issue.message.includes("CheckVAT8") && issue.level === "warning"));
  sample = fixtureInvoice();
  const discountLine = product(); setField(discountLine, "Feature", "3"); setField(discountLine, "Total", "20"); setField(discountLine, "VATAmount", "2"); setField(discountLine, "Amount", "22");
  const giftLine = product(); setField(giftLine, "Feature", "2");
  sample.children.find(child => child.tagName === "Products").children.push(discountLine, giftLine);
  setField(sample, "Total", "80"); setField(sample, "VATAmount", "8"); setField(sample, "Amount", "88");
  assert.ok(!reportFor(sample).issues.some(issue => issue.message.includes("lệch tổng dòng")));
  const { specialProductIssues } = load("lib/softdreams/special-rules.ts");
  const vehicle = { SKhung: "frame", SMay: "engine", LTSan: "1", TTTSan: "0", XXu: "0", SSPKTCLXXuong: "certificate" };
  assert.equal(specialProductIssues("1", "5", JSON.stringify(vehicle)).length, 0);
  assert.ok(specialProductIssues("1", "5", JSON.stringify({ ...vehicle, BKSPTVChuyen: "foreign-key" })).length);
  const optionalPrefix = { ...vehicle, SGCNATKThuat: "", MNSXuat: "VN", TLTSDKy: "vehicle", NSXuat: "1900" };
  assert.ok(specialProductIssues("1", "5", JSON.stringify(optionalPrefix)).some(message => message.includes("NSXuat")));
  delete optionalPrefix.SGCNATKThuat;
  assert.equal(specialProductIssues("1", "5", JSON.stringify(optionalPrefix)).length, 0); // Missing first optional field ends the validation chain.
  const { vat8SnapshotWarning } = load("lib/softdreams/vat8-snapshot.ts");
  assert.ok(vat8SnapshotWarning("1C27TAA", "2027-01-01", [8]));
  assert.equal(vat8SnapshotWarning("1C26TAA", "2026-12-01", [8]), null);
  assert.equal(vat8SnapshotWarning("3C27TAA", "2027-01-01", [8]), null);
  assert.equal(vat8SnapshotWarning("1C27TAA", "2027-01-01", [8], true), null);
  const { applyInvoiceRange } = load("lib/softdreams/invoice-range.ts");
  const { createEmptyInvoice } = load("lib/softdreams/invoice.ts");
  const rangeInvoice = createEmptyInvoice();
  rangeInvoice.products = ["1", "2", "3", "4"].map(feature => ({ ...rangeInvoice.products[0], feature }));
  assert.equal(applyInvoiceRange(rangeInvoice, "1").products.map(row => row.feature).join(","), "5,2,3,4");
  let invalid = fixtureInvoice();
  invalid.children = invalid.children.filter((child) => child.tagName !== "Ikey");
  assert.ok(validateXmlDocument(fixtureDocument([invalid]), noConditions).issues.some((issue) => issue.path.endsWith("/Ikey") && issue.level === "error"));
  invalid = fixtureInvoice();
  invalid.children.push(field("ArisingDate", "31/02/2026"), field("UnknownTag", "bad"));
  let xmlReport = validateXmlDocument(fixtureDocument([invalid]), noConditions);
  assert.ok(xmlReport.issues.some((issue) => issue.message.includes("lặp")));
  assert.ok(xmlReport.issues.some((issue) => issue.path.endsWith("/UnknownTag")));
  invalid = fixtureInvoice();
  invalid.children.find((child) => child.tagName === "ArisingDate").textContent = "31/02/2026";
  assert.ok(validateXmlDocument(fixtureDocument([invalid]), noConditions).issues.some((issue) => issue.path.endsWith("/ArisingDate")));
  invalid = fixtureInvoice();
  invalid.children.find((child) => child.tagName === "Amount").textContent = "999";
  assert.ok(validateXmlDocument(fixtureDocument([invalid]), noConditions).issues.some((issue) => issue.path.endsWith("/Amount") && issue.level === "warning"));
  const vehicleInvoice = fixtureInvoice();
  setField(lineOf(vehicleInvoice), "Feature", "5");
  setField(lineOf(vehicleInvoice), "Extra", JSON.stringify(vehicle));
  xmlReport = validateXmlDocument(fixtureDocument([vehicleInvoice, vehicleInvoice]), { household: true, businessCustomer: true, specialGoods: true });
  assert.ok(xmlReport.issues.some((issue) => issue.message.includes("trùng")));
  for (const tag of ["LocationCode", "CusTaxCode", "ProvinceCode", "CommuneName"]) {
    assert.ok(xmlReport.issues.some((issue) => issue.path.endsWith("/" + tag)));
  }
  const { getSoftdreamsDomain, softdreamsEndpoint } = load("lib/softdreams/config.server.ts");
  testEnv.SOFTDREAMS_BASE_URL = "https://changed.example/";
  assert.equal(getSoftdreamsDomain(), "https://changed.example");
  assert.equal(softdreamsEndpoint("invoice"), "https://changed.example/api/publish/importInvoice");
  testEnv.SOFTDREAMS_BASE_URL = "https://changed.example/unexpected-path";
  assert.throws(() => getSoftdreamsDomain());
  testEnv.SOFTDREAMS_BASE_URL = "https://test7802.softdreams.vn";
  const { createAuthen } = load("lib/softdreams/auth.server.ts");
  const nonce = "AbCdEf0123456789AbCdEf0123456789AB";
  const timestamp = 1795000000;
  const generated = createAuthen("post", timestamp, nonce);
  const signature = require("node:crypto").createHash("md5").update("POST" + timestamp + nonce).digest("base64");
  assert.equal(generated.split(":")[0], signature);
  assert.equal(generated.split(":")[1], nonce);
  assert.equal(generated.split(":")[2], String(timestamp));
  assert.equal(generated.split(":")[3], "test-user");
  assert.equal(generated.split(":")[4], "test-password");
  testEnv.SOFTDREAMS_PASSWORD = "changed-password";
  assert.equal(createAuthen("POST", timestamp, nonce).split(":")[4], "changed-password");
  delete testEnv.SOFTDREAMS_PASSWORD;
  assert.throws(() => createAuthen("POST"));
  testEnv.SOFTDREAMS_PASSWORD = "test-password";
  assert.match(createAuthen("POST").split(":")[1], /^[A-Za-z0-9]{32}$/);
  assert.notEqual(createAuthen("POST"), createAuthen("POST"));
  const { initialInvoice, buildInvoice } = load("lib/softdreams/invoice.ts");
  const { validateInvoice } = load("lib/softdreams/validate.ts");
  const { POST } = load("app/api/invoice-drafts/route.ts");
  const invoice = structuredClone(initialInvoice);
  invoice.date = "2026-11-11";
  invoice.buyer = "a]]>b";
  invoice.vatRate = 0;
  invoice.products[0].vat = 0;
  invoice.products[0].price = 1000000;
  let xml = buildInvoice(validateInvoice(invoice));
  assert.ok(xml.includes("<ArisingDate>11/11/2026</ArisingDate>"));
  assert.ok(xml.includes("<VATAmount>0</VATAmount>"));
  assert.ok(xml.includes("]]]]><![CDATA[>"));
  assert.ok(!xml.includes("<Pattern>"));
  invoice.extra = '{ "note": "A & B", "count": 2 }';
  invoice.products[0].extra = '{"item":"value"}';
  invoice.customerEmails = "a@example.com,b@example.com";
  invoice.passportNo = "P12345";
  xml = buildInvoice(validateInvoice(invoice));
  assert.ok(xml.includes('<Extra>{"note":"A &amp; B","count":2}</Extra>'));
  assert.ok(xml.includes("<PassportNo>P12345</PassportNo>"));
  assert.ok(xml.includes("<CusEmails>a@example.com,b@example.com</CusEmails>"));
  assert.ok(xml.includes('<Extra>{"item":"value"}</Extra>'));
  invoice.products[0].discountAmount = 100000;
  xml = buildInvoice(validateInvoice(invoice));
  assert.ok(xml.includes("<Total>900000</Total>"));
  assert.throws(() => validateInvoice({ ...invoice, date: "2026-02-30" }));
  const makeRequest = (value) => new Request("http://localhost/api/invoice-drafts", {
    method: "POST", headers: { "Content-Type": "application/json", origin: "http://localhost" },
    body: JSON.stringify({ invoice: value, auth: { type: "basic", secret: "user:pass" }, domain: "https://attacker.invalid" }),
  });
  let calls = 0;
  upstreamFetch = async (url, options) => {
    calls++;
    assert.equal(url, "https://test7802.softdreams.vn/api/publish/importInvoice");
    assert.equal(options.method, "POST");
    assert.equal(options.headers.get("Authorization"), null);
    const authen = options.headers.get("Authentication");
    assert.ok(authen);
    const parts = authen.split(":");
    assert.equal(parts.length, 5);
    assert.match(parts[1], /^[A-Za-z0-9]{32}$/);
    assert.ok(Math.abs(Number(parts[2]) - Math.floor(Date.now() / 1000)) <= 2);
    assert.equal(authen, createAuthen("POST", Number(parts[2]), parts[1]));
    const payload = JSON.parse(options.body);
    assert.equal(payload.Pattern, invoice.pattern);
    assert.equal(payload.Serial, undefined);
    assert.equal(payload.Convert, 0);
    assert.equal(payload.updateCus, undefined);
    assert.equal(payload.XmlData, xml);
    return new Response(JSON.stringify({ Status: 4, ErrorCode: 1, Data: { KeyInvoiceMsg: { test: "Lỗi" } } }), { status: 200 });
  };
  const result = await (await POST(makeRequest(invoice))).json();
  assert.equal(result.status, 200);
  assert.equal(result.ok, false);
  assert.ok(result.body.includes("KeyInvoiceMsg"));
  upstreamFetch = async () => new Response(JSON.stringify({ Status: "2", ErrorCode: "0" }));
  assert.equal((await (await POST(makeRequest(invoice))).json()).ok, true);
  assert.equal((await POST(makeRequest({ ...invoice, ikey: "" }))).status, 400);
  upstreamFetch = async () => { throw new Error("network"); };
  assert.equal((await POST(makeRequest(invoice))).status, 502);
  assert.equal(calls, 1);
  // Regression theo docs/importInvoice_validate.md (TT78/Receipt).
  const fresh = () => ({ ...structuredClone(initialInvoice), date: "2026-11-19" });
  let rules = fresh();
  rules.pattern = ""; rules.serial = ""; rules.date = "";
  assert.doesNotThrow(() => validateInvoice(rules));
  rules = fresh(); rules.amountInWords = "";
  assert.throws(() => validateInvoice(rules), /amountInWords/);
  rules = fresh(); rules.tax = "12345";
  assert.throws(() => validateInvoice(rules), /tax/);
  rules = fresh(); rules.buyer = ""; rules.customer = ""; rules.tax = "";
  assert.throws(() => validateInvoice(rules), /customer/);
  rules = fresh(); rules.date = "2025-11-19";
  assert.throws(() => validateInvoice(rules), /date/);
  rules = fresh(); rules.vatRate = -3; rules.products[0].vat = -3;
  assert.throws(() => validateInvoice(rules), /vatRateOther/);
  rules.vatRateOther = "7.25"; rules.products[0].vatRateOther = "7.25";
  assert.doesNotThrow(() => validateInvoice(rules));
  assert.ok(buildInvoice(rules).includes("<VATRateOther>7.25</VATRateOther>"));
  rules = fresh(); rules.vatRate = -5;
  assert.throws(() => validateInvoice(rules), /CTTC/);
  rules.products[0].vat = -5;
  assert.doesNotThrow(() => validateInvoice(rules));
  for (const rate of [-7, -6, -2, -1, 0, 5, 8, 10]) {
    rules = fresh(); rules.vatRate = rate; rules.products[0].vat = rate;
    assert.doesNotThrow(() => validateInvoice(rules));
  }
  rules = fresh(); rules.products[0].discount = 101;
  assert.throws(() => validateInvoice(rules), /100%/);
  rules = fresh(); rules.products[0].feature = "5";
  assert.throws(() => validateInvoice(rules), /Feature 5/);
  rules.specialInvoice = "2"; rules.products[0].extra = '{"BKSPTVChuyen":"29A-12345"}';
  assert.doesNotThrow(() => validateInvoice(rules));
  rules = fresh(); rules.products[0].extra = '{"SKhung":"test"}';
  assert.throws(() => validateInvoice(rules), /đặc trưng/);
  rules = fresh(); rules.products[0].amountOverride = "123.45";
  assert.ok(buildInvoice(validateInvoice(rules)).includes("<Amount>123.45</Amount>"));
  rules = fresh(); rules.products[0].price = 1000000; rules.products.push({ ...rules.products[0], feature: "3", price: 100000 });
  assert.ok(buildInvoice(validateInvoice(rules)).includes("<Total>900000</Total>"));
  rules = fresh(); rules.profile = "receipt"; rules.currency = "USD";
  assert.throws(() => validateInvoice(rules), /VND/);
  rules.currency = "VND"; rules.products[0].feature = "3";
  assert.throws(() => validateInvoice(rules), /Biên lai/);
  rules = fresh(); rules.fees.push({ name: "Phí", amount: "100", feeRate: "", vatRate: "", vatRateOther: "", vatAmount: "", totalCharge: "" });
  assert.ok(buildInvoice(validateInvoice(rules)).includes("<InvoiceFee>"));
  assert.ok(!buildInvoice(rules).includes("<BusinessProdGroupCode>"));
  assert.ok(!buildInvoice(rules).includes("<Gross>"));
  rules = fresh(); rules.tax = "010 1234567"; rules.address = "Test address"; rules.pattern = " 1c26ttr ";
  assert.equal(validateInvoice(rules).tax, "0101234567");
  assert.equal(validateInvoice(rules).pattern, "1C26TTR");
  rules = fresh(); rules.products[0].feature = "";
  assert.ok(!buildInvoice(validateInvoice(rules)).includes("<Feature>"));
  rules = fresh(); rules.specialInvoice = "1";
  rules.products[0].feature = "5";
  rules.products[0].extra = JSON.stringify({ SKhung: "frame", SMay: "engine", LTSan: "1", TTTSan: "0", XXu: "0", SSPKTCLXXuong: "certificate" });
  assert.throws(() => validateInvoice(rules), /provinceCode/);
  rules.products[0].extra = JSON.stringify({ SKhung: "frame", SMay: "engine", Pos: 1 });
  assert.doesNotThrow(() => validateInvoice(rules)); // Old vehicle format does not require the eight buyer fields.
  const { invoiceIssues } = load("lib/softdreams/validate.ts");
  rules.products[0].extra = JSON.stringify({ SKhung: "frame" });
  assert.ok(invoiceIssues(rules).some(issue => issue.field === "products[0].extra.SMay"));
  const badVehicle = fixtureInvoice();
  setField(lineOf(badVehicle), "Feature", "5");
  setField(lineOf(badVehicle), "Extra", JSON.stringify({ SKhung: "frame" }));
  assert.ok(reportFor(badVehicle, { specialInvoice: "1" }).issues.some(issue => issue.path.endsWith("/Extra/SMay")));
  rules = fresh(); rules.products[0].vatRateOther = "100"; rules.products[0].vat = -3;
  assert.throws(() => validateInvoice(rules), /99.99/);
  console.log("PASS: XML, validation, fixed endpoint, auth, business errors, success, network failure. No external requests.");
}
main().catch((error) => { console.error(error); process.exitCode = 1; });
