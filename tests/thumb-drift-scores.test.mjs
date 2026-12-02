import assert from "node:assert/strict";
import { mkdtemp, readFile, realpath, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, dirname, join } from "node:path";
import { test } from "node:test";
import { Miniflare } from "miniflare";
import ts from "typescript";

const scoreUrl = "http://leaderboard.local/thumb-drift/api/scores";
const workerSource = new URL("../worker/thumb-drift-scores.ts", import.meta.url);

const replayFixture = `
  export async function verifyReplay(replay) {
    if (!["first", "second", "third"].includes(replay)) return null;
    const index = ["first", "second", "third"].indexOf(replay);
    return {
      id: String(index + 1).repeat(64), car: "Sable 180",
      score: [1000, 1200, 1200][index], distance: [930, 1020, 1090][index],
      scrapes: 3, kisses: 2, nearMisses: 1, driftSeconds: 12.4,
      wetDriftSeconds: 5.1, freightPasses: 1, patrolClears: 0,
      playedSeconds: 29, reason: "Hard wall impact",
    };
  }
`;

async function makeRuntime(directory) {
  const source = await readFile(workerSource, "utf8");
  const worker = ts.transpileModule(source, {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 },
  }).outputText;

  return new Miniflare({
    compatibilityDate: "2026-01-01",
    modules: [
      { type: "ESModule", path: "index.mjs", contents: `
        import { ThumbDriftScores, handleThumbDriftScores } from "./scores.mjs";
        export { ThumbDriftScores };
        export default { fetch(request, env) {
          return handleThumbDriftScores(request, env.BOARD);
        } };
      ` },
      { type: "ESModule", path: "scores.mjs", contents: worker },
      { type: "ESModule", path: "thumb-drift-replay.mjs", contents: replayFixture },
    ],
    durableObjects: { BOARD: { className: "ThumbDriftScores", useSQLite: true } },
    durableObjectsPersist: directory,
  });
}

function post(runtime, fields, origin = new URL(scoreUrl).origin) {
  return runtime.dispatchFetch(scoreUrl, {
    method: "POST",
    headers: { "Content-Type": "application/json", Origin: origin },
    body: JSON.stringify(fields),
  });
}

test("SQLite Durable Object verifies, ranks, deduplicates, and persists scores across starts", async () => {
  const tempRoot = await realpath(tmpdir());
  const directory = await mkdtemp(join(tempRoot, "td-score-sqlite-"));
  let runtime;
  try {
    runtime = await makeRuntime(directory);
    const empty = await runtime.dispatchFetch(scoreUrl);
    assert.equal(empty.headers.get("cache-control"), "no-store");
    assert.deepEqual(await empty.json(), { entries: [], canSubmit: true });

    assert.equal((await post(runtime, { name: "SABLE", replay: "first" }, "https://other.local")).status, 403);
    assert.equal((await post(runtime, { name: "SaBLE", replay: "first" })).status, 400);
    assert.equal((await post(runtime, { name: "SABLE", replay: "invalid" })).status, 422);
    const oversized = new ReadableStream({
      start(controller) {
        controller.enqueue(new Uint8Array(32_768));
        controller.enqueue(new Uint8Array(32_769));
        controller.close();
      },
    });
    const oversizeResponse = await runtime.dispatchFetch(scoreUrl, {
      method: "POST", headers: { "Content-Type": "application/json" }, body: oversized, duplex: "half",
    });
    assert.equal(oversizeResponse.status, 413);

    const result = await post(runtime, { name: "SABLE", replay: "first", score: 900000 });
    assert.equal(result.status, 200);
    const { entry } = await result.json();
    assert.equal(entry.score, 1000);
    assert.equal(entry.nearMisses, 1);
    assert.equal(entry.scrapes, 3);
    assert.ok(Number.isFinite(Date.parse(entry.createdAt)));
    const duplicate = await post(runtime, { name: "OTHER", replay: "first" });
    assert.deepEqual(await duplicate.json(), { entry });
    assert.equal((await post(runtime, { name: "NIGHT", replay: "second" })).status, 200);
    assert.equal((await post(runtime, { name: "DRIFT", replay: "third" })).status, 200);
    await runtime.dispose();
    runtime = undefined;

    runtime = await makeRuntime(directory);
    const reopened = await runtime.dispatchFetch(scoreUrl);
    const { entries } = await reopened.json();
    assert.deepEqual(entries.map(({ name, score, distance }) => [name, score, distance]), [
      ["DRIFT", 1200, 1090],
      ["NIGHT", 1200, 1020],
      ["SABLE", 1000, 930],
    ]);
  } finally {
    await runtime?.dispose();
    if (dirname(directory) === tempRoot && basename(directory).startsWith("td-score-sqlite-")) {
      await rm(directory, { recursive: true, force: true });
    }
  }
});
