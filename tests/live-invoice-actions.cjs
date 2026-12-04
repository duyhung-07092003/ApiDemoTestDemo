const assert = require("node:assert/strict");
const fs = require("node:fs"), path = require("node:path"), vm = require("node:vm"), crypto = require("node:crypto"), ts = require("typescript");
const env = { SOFTDREAMS_BASE_URL: "https://tenant.example", SOFTDREAMS_USERNAME: "test-user", SOFTDREAMS_PASSWORD: "test-password" };
const cache = new Map(); let upstream;
function load(file) {
  file = path.resolve(file);
  if (cache.has(file)) return cache.get(file);
  const module = { exports: {} }; cache.set(file, module.exports);
  const code = ts.transpileModule(fs.readFileSync(file, "utf8"), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
  const localRequire = name => name === "server-only" ? {} : name.startsWith("node:") ? require(name) : load(name.startsWith("@/") ? name.slice(2) + ".ts" : path.resolve(path.dirname(file), name + ".ts"));
  vm.runInNewContext(code, { module, exports: module.exports, require: localRequire, process: { env }, URL, Request, Response, Headers, AbortController, setTimeout, clearTimeout, Buffer, performance, structuredClone, fetch: (...args) => upstream(...args) }, { filename: file });
  return module.exports;
}
async function main() {
  const { POST } = load("app/api/invoice-actions/route.ts");
  const { initialInvoice } = load("lib/softdreams/invoice.ts");
  const { initialReplacement } = load("lib/softdreams/replacement-invoice.ts");
  const invoice = { ...structuredClone(initialInvoice), ikey: "AUTO_ISSUE_0001", date: "2026-12-03", pattern: "1C26TAA", issueInvNo: "" };
  const makeRequest = (body, origin = "http://localhost") => new Request("http://localhost/api/invoice-actions", { method: "POST", headers: { origin, "Content-Type": "application/json" }, body: JSON.stringify(body) });
  let calls = 0;
  upstream = async (url, options) => {
    calls++;
    assert.equal(options.method, "POST"); assert.equal(options.cache, "no-store"); assert.equal(options.redirect, "error");
    const [signature, nonce, timestamp, username, password] = options.headers.get("Authentication").split(":");
    assert.equal(username, env.SOFTDREAMS_USERNAME); assert.equal(password, env.SOFTDREAMS_PASSWORD);
    assert.equal(signature, crypto.createHash("md5").update("POST" + timestamp + nonce).digest("base64"));
    const body = JSON.parse(options.body);
    if (String(url).endsWith("/api/business/cancelInvoice")) {
      assert.equal(JSON.stringify(body), '{"Ikey":"AUTO_ORIG_0001","Pattern":"1C26TAA"}');
      assert.ok(!Object.hasOwn(body, "XmlData"));
    } else {
      assert.match(body.XmlData, /<GrossValue10>100000<\/GrossValue10>/);
      assert.match(body.XmlData, /<VatAmount10>10000<\/VatAmount10>/);
      assert.match(body.XmlData, /<Amount10>110000<\/Amount10>/);
      assert.match(body.XmlData, /<GrossValueContractor>0<\/GrossValueContractor>/);
      assert.match(body.XmlData, /<AmountOther>0<\/AmountOther>/);
    }
    if (String(url).endsWith("/api/publish/importAndIssueInvoice")) {
      assert.equal(body.updateCus, false); assert.match(body.XmlData, /<Invoices>/);
      assert.match(body.XmlData, /<Ikey>AUTO_ISSUE_0001<\/Ikey>/);
    } else if (String(url).endsWith("/api/business/adjustInvoice")) {
      assert.equal(body.Ikey, "AUTO_ORIG_0001"); assert.match(body.XmlData, /^<AdjustInv>/);
      assert.match(body.XmlData, /<Type>2<\/Type>/);
      assert.ok(!Object.hasOwn(body, "OriginalIkey")); assert.ok(!Object.hasOwn(body, "AdjustReason"));
    } else if (String(url).endsWith("/api/business/replaceInvoice")) {
      assert.equal(String(url), "https://tenant.example/api/business/replaceInvoice");
      assert.equal(body.Ikey, "AUTO_ORIG_0001"); assert.match(body.XmlData, /^<ReplaceInv>/);
    }
    return Response.json(String(url).endsWith("/api/business/cancelInvoice") ? { Status: 2, Message: "Ok" } : { Status: 2, ErrorCode: 0, Message: "Ok" });
  };
  const issue = { action: "import-and-issue", invoices: [invoice], modes: ["single"], updateCus: false, ikeyEmail: "", convert: false };
  let reply = await POST(makeRequest(issue)); assert.equal(reply.status, 200); assert.equal((await reply.json()).ok, true);
  const replace = { action: "replace-invoice", invoice: { ...invoice, ikey: "AUTO_REP_0001" }, mode: "single", options: { ...structuredClone(initialReplacement), originalIkey: "AUTO_ORIG_0001" } };
  reply = await POST(makeRequest(replace)); assert.equal(reply.status, 200); assert.equal((await reply.json()).ok, true);
  const adjust = { ...replace, action: "adjust-invoice", invoice: { ...invoice, ikey: "AUTO_ADJ_0001" } };
  reply = await POST(makeRequest(adjust)); assert.equal(reply.status, 200); assert.equal((await reply.json()).ok, true);
  const cancel = { action: "cancel-invoice", ikey: " AUTO_ORIG_0001 ", pattern: " 1C26TAA " };
  reply = await POST(makeRequest(cancel)); assert.equal(reply.status, 200); assert.equal((await reply.json()).ok, true);
  assert.equal((await POST(makeRequest({ ...issue, action: "unsupported" }))).status, 400);
  assert.equal((await POST(makeRequest({ ...issue, invoices: [{ ...invoice, issueInvNo: "abc" }] }))).status, 400);
  assert.equal((await POST(makeRequest({ ...replace, options: { ...replace.options, originalIkey: "" } }))).status, 400);
  assert.equal((await POST(makeRequest(issue, "https://untrusted.example"))).status, 403);
  assert.equal((await POST(makeRequest({ ...adjust, options: { ...adjust.options, originalIkey: "" } }))).status, 400);
  assert.equal((await POST(makeRequest({ ...cancel, ikey: "  " }))).status, 400);
  const missingIkey = await POST(makeRequest({ action: "cancel-invoice", pattern: "1C26TAA" }));
  assert.equal(missingIkey.status, 400);
  assert.match((await missingIkey.json()).message, /Ikey không được bỏ trống/);
  assert.equal((await POST(makeRequest(cancel, "https://untrusted.example"))).status, 403);
  assert.equal(calls, 4);
  upstream = async (url) => {
    assert.equal(String(url), "https://tenant.example/api/business/cancelInvoice");
    return Response.json({ Status: 2, Message: "Ok", Data: { KeyInvoiceNo: { "NEW-KEY": "123" } } });
  };
  reply = await POST(makeRequest(cancel));
  const replaced = await reply.json();
  assert.equal(replaced.status, 200);
  assert.equal(replaced.ok, true);
  assert.match(replaced.body, /KeyInvoiceNo/);
  upstream = async (url) => {
    assert.equal(String(url), "https://tenant.example/api/business/cancelInvoice");
    return Response.json({ Status: 4, ErrorCode: 164, Message: "Thao tác huỷ không hợp lệ", Data: { KeyInvoiceMsg: { AUTO_ORIG_0001: "Hoá đơn chưa có kết quả CQT" } } }, { status: 409 });
  };
  reply = await POST(makeRequest(cancel));
  const blocked = await reply.json();
  assert.equal(blocked.status, 409);
  assert.equal(blocked.ok, false);
  assert.match(blocked.body, /KeyInvoiceMsg/);
  console.log("PASS: live issue, replacement, adjustment and cancellation routes use server auth, exact endpoints, validation and origin checks; upstream mocked.");
}
main().catch(error => { console.error(error); process.exitCode = 1; });
