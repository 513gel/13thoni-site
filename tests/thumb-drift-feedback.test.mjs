import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import { Miniflare } from "miniflare";
import ts from "typescript";

const origin = "http://feedback.local";
const endpoint = origin + "/thumb-drift/api/feedback";

test("feedback accepts valid idempotent writes and only exposes reports with the owner token", async () => {
  const source = await readFile(new URL("../worker/thumb-drift-feedback.ts", import.meta.url), "utf8");
  const { outputText } = ts.transpileModule(source.replace(/^export (?!class )/gm, ""), {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext },
  });
  const runtime = new Miniflare({
    modules: true,
    script: outputText + `
      export default { fetch(request, env) {
        const limiter = { async limit({ key }) { return { success: key !== 'limit-test' }; } };
        return handleKowanFeedback(request, env.REPORTS, limiter, 'fixture-inbox-token');
      } };
    `,
    durableObjects: { REPORTS: { className: "KowanFeedback", useSQLite: true } },
  });
  const send = (payload, headers = {}) => runtime.dispatchFetch(endpoint, {
    method: "POST",
    headers: { Origin: origin, "Content-Type": "application/json", ...headers },
    body: typeof payload === "string" ? payload : JSON.stringify(payload),
  });
  const read = (suffix = "", token = "fixture-inbox-token") => runtime.dispatchFetch(endpoint + suffix, {
    headers: { Authorization: `Bearer ${token}` },
  });

  try {
    const report = { id: "a".repeat(32), kind: "bug", message: "  A floating <truck> at the bridge. 🏎️  " };
    assert.equal((await runtime.dispatchFetch(endpoint)).status, 404);
    assert.equal((await read("", "wrong-token")).status, 404);
    assert.equal((await send(report, { Origin: "https://cross-origin.test" })).status, 403);
    assert.equal((await send(report, { "Sec-Fetch-Site": "cross-site" })).status, 403);
    assert.equal((await send(report, { "Content-Type": "text/plain" })).status, 415);
    assert.equal((await send(report, { "CF-Connecting-IP": "limit-test" })).status, 429);
    assert.equal((await send("{" + " ".repeat(17_000))).status, 413);
    assert.equal((await send({ ...report, kind: "other" })).status, 400);
    assert.equal((await send({ ...report, message: "too short" })).status, 400);
    assert.equal((await send({ ...report, extra: "not a report field" })).status, 400);

    const accepted = await send(report, { "Sec-Fetch-Site": "same-origin" });
    assert.equal(accepted.status, 201);
    assert.deepEqual(await accepted.json(), { accepted: true, id: report.id });
    assert.equal((await send(report)).status, 200);
    assert.equal((await send({ ...report, message: "A different valid message." })).status, 409);
    const owner = await read();
    assert.equal(owner.headers.get("Cache-Control"), "no-store");
    const { reports, before } = await owner.json();
    assert.equal(before, null);
    assert.equal(reports.length, 1);
    assert.equal(reports[0].message, report.message.trim());
    assert.equal(reports[0].kind, report.kind);
    assert.deepEqual((await (await read(`?before=${reports[0].sequence}`)).json()).reports, []);
  } finally {
    await runtime.dispose();
  }
});
