import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import { Miniflare } from "miniflare";
import ts from "typescript";

const origin = "http://run-activity.local";
const start = origin + "/thumb-drift/api/run-start";
const report = origin + "/thumb-drift/api/run-activity";
const ownerKey = "4".repeat(64);
const ownerHash = createHash("sha256").update(ownerKey).digest("hex");

test("run activity counts retries in every mode, deduplicates browsers, and keeps totals private", async () => {
  const source = await readFile(new URL("../worker/thumb-drift-run-activity.ts", import.meta.url), "utf8");
  const { outputText } = ts.transpileModule(source.replace(/^export (?!class )/gm, ""), {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext },
  });
  const runtime = new Miniflare({
    modules: true,
    script: outputText + "\nexport default { fetch(request, env) {\n" +
      "const limiter = { async limit({ key }) { return { success: key !== 'limited' }; } };\n" +
      "return handleKowanRunActivity(request, env.ACTIVITY, limiter, " + JSON.stringify(ownerHash) + "); } };",
    durableObjects: { ACTIVITY: { className: "KowanRunActivity", useSQLite: true } },
  });
  const send = (payload, headers) => runtime.dispatchFetch(start, {
    method: "POST",
    headers: { Origin: origin, "Content-Type": "application/json", ...headers },
    body: typeof payload === "string" ? payload : JSON.stringify(payload),
  });
  const auth = { Authorization: "Bearer " + ownerKey };
  try {
    const first = { browser: "a".repeat(32), mode: "endless" };
    const second = "b".repeat(32);
    assert.equal((await runtime.dispatchFetch(report)).status, 404);
    assert.equal((await runtime.dispatchFetch(report, { headers: { Authorization: "Bearer " + "7".repeat(64) } })).status, 404);
    assert.equal((await runtime.dispatchFetch(report + "?days=91", { headers: auth })).status, 400);
    assert.equal((await runtime.dispatchFetch(start)).status, 405);
    assert.equal((await send(first, { Origin: "https://unrelated.test" })).status, 403);
    assert.equal((await send(first, { "Content-Type": "text/plain" })).status, 415);
    assert.equal((await send(first, { "Sec-Fetch-Site": "cross-site" })).status, 403);
    assert.equal((await send(first, { "CF-Connecting-IP": "limited" })).status, 429);
    assert.equal((await send({ ...first, mode: "tutorial" })).status, 400);
    assert.equal((await send({ ...first, ip: "127.0.0.1" })).status, 400);
    assert.equal((await send({ ...first, browser: "unexpected" })).status, 400);
    assert.equal((await send("{" + " ".repeat(500))).status, 400);
    assert.equal((await send(first, { "Sec-GPC": "1" })).status, 204);
    assert.equal((await send(first, { DNT: "1" })).status, 204);
    for (const payload of [first, first, { ...first, mode: "expressway" }, { browser: second, mode: "daily" }, { browser: null, mode: "daily" }]) {
      assert.equal((await send(payload)).status, 204);
    }
    const response = await runtime.dispatchFetch(report + "?days=1", { headers: auth });
    assert.equal(response.status, 200);
    assert.equal(response.headers.get("Cache-Control"), "no-store");
    const data = await response.json();
    assert.deepEqual(data.total, { runs: 5, browsers: 2 });
    assert.equal(data.from, data.through);
    assert.deepEqual(data.daily, [{ day: data.through, ...data.total }]);
    assert.deepEqual(data.modes, [
      { mode: "daily", runs: 2, browsers: 1 },
      { mode: "endless", runs: 2, browsers: 1 },
      { mode: "expressway", runs: 1, browsers: 1 },
    ]);
    assert.ok(!JSON.stringify(data).includes(first.browser));
  } finally {
    await runtime.dispose();
  }
});
