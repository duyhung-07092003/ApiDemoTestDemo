const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const crypto = require("node:crypto");
const ts = require("typescript");

const env = {
  SOFTDREAMS_BASE_URL: "https://tenant.example",
  SOFTDREAMS_USERNAME: "api-user",
  SOFTDREAMS_PASSWORD: "api-password",
};
const cache = new Map();
let upstream;
function load(filename) {
  filename = path.resolve(filename);
  if (cache.has(filename)) return cache.get(filename);
  const module = { exports: {} };
  const code = ts.transpileModule(fs.readFileSync(filename, "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  const localRequire = (name) => name === "server-only" ? {} : name.startsWith("node:") ? require(name)
    : load(name.startsWith("@/") ? name.slice(2) + ".ts" : path.resolve(path.dirname(filename), name + ".ts"));
  vm.runInNewContext(code, {
    module, exports: module.exports, require: localRequire, process: { env },
    URL, Request, Response, AbortController, setTimeout, clearTimeout,
    fetch: (...args) => upstream(...args),
  }, { filename });
  cache.set(filename, module.exports);
  return module.exports;
}

async function main() {
  const cases = [
    ["invoice-strip/getStripsInfo", "POST", "POST", ""],
    ["company/getRegister", "POST", "POST", ""],
    ["category/getregistertemp", "GET", "GET", "?pattern=1C26TAA"],
  ];
  for (const [endpoint, localMethod, upstreamMethod, query] of cases) {
    const handler = load(`app/api/${endpoint}/route.ts`)[localMethod];
    const request = (origin = "http://localhost") => new Request(`http://localhost/api/${endpoint}${query}`, {
      method: localMethod, headers: { origin },
    });
    let calls = 0;
    upstream = async (url, options) => {
      calls++;
      assert.equal(String(url), `${env.SOFTDREAMS_BASE_URL}/api/${endpoint}${query}`);
      assert.equal(options.method ?? "GET", upstreamMethod);
      assert.equal(options.cache, "no-store");
      assert.equal(options.redirect, "error");
      const [signature, nonce, timestamp, username, password] = options.headers.Authentication.split(":");
      assert.equal(username, env.SOFTDREAMS_USERNAME);
      assert.equal(password, env.SOFTDREAMS_PASSWORD);
      assert.equal(signature, crypto.createHash("md5").update(upstreamMethod + timestamp + nonce).digest("base64"));
      if (upstreamMethod === "POST") assert.equal(options.body, "{}");
      return Response.json({ sample: true });
    };
    const response = await handler(request());
    assert.equal(response.status, 200);
    assert.equal(response.headers.get("Cache-Control"), "no-store");
    assert.deepEqual(await response.json(), { sample: true });
    env.SOFTDREAMS_BASE_URL = "https://changed.example";
    env.SOFTDREAMS_PASSWORD = "changed-password";
    assert.equal((await handler(request())).status, 200);
    assert.equal((await handler(request("https://untrusted.example"))).status, 403);
    assert.equal(calls, 2);
    if (query) {
      assert.equal((await handler(new Request(`http://localhost/api/${endpoint}`))).status, 400);
      assert.equal(calls, 2);
    }
    upstream = async () => { throw new Error(env.SOFTDREAMS_PASSWORD); };
    const failed = await handler(request());
    assert.equal(failed.status, 502);
    assert.ok(!(await failed.text()).includes(env.SOFTDREAMS_PASSWORD));
  }
  console.log("PASS: 3 API routes use runtime env, correct Authentication/method, no cache, origin/input validation, and safe network errors. No external requests.");
}
main().catch((error) => { console.error(error); process.exitCode = 1; });
