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
    const runs = ["first", "second", "third", "far"];
    const index = runs.indexOf(replay === "first-again" ? "first" : replay);
    const filler = typeof replay === "string" && /^lap-[0-9]{2}$/.test(replay) ? Number(replay.slice(4)) : null;
    if (index<0 && filler===null) return null;
    if (filler!==null) {
      return {
        id: (filler + 16).toString(16).padStart(64, "0"), car: "Sable 180",
        score: filler, distance: filler, scrapes: 0, kisses: 0, nearMisses: 0, driftSeconds: 0,
        longestDriftTicks: 0, anglePoints: 0, wetDriftSeconds: 0, freightPasses: 0, patrolClears: 0,
        playedSeconds: 1, reason: "Hard wall impact",
      };
    }
    return {
      id: String(index + 1).repeat(64), car: index===2 ? "Ridgeback X4" : "Sable 180",
      score: replay === "first-again" ? 999999 : [1000, 1200, 1200, 900][index],
      distance: [930, 1020, 1090, 2000][index],
      scrapes: 3, kisses: [2,4,4,0][index], nearMisses: [1,5,3,0][index], driftSeconds: 12.4,
      longestDriftTicks: replay === "first-again" ? 1200 : [960,0,400,200][index],
      anglePoints: [0,18,47,16][index],
      wetDriftSeconds: [5.1,0,4.1,1][index], freightPasses: 1, patrolClears: 0,
      playedSeconds: 29, reason: "Hard wall impact",
    };
  }
`;

const legacySchemaFixture = legacy => {
  const hasAngle = legacy !== "before-angle";
  const tagRule = legacy === "short-tags"
    ? "CONSTRAINT allowed_public_tag CHECK (length(name) BETWEEN 1 AND 5)"
    : "CHECK (length(name) = 5 AND name NOT GLOB '*[^A-Z]*')";
  const originalTag = legacy === "short-tags" ? "A! 7" : "SABLE";
  return `
  export class ThumbDriftScores {
    constructor(state) {
      this.db = state.storage.sql;
    }
    async fetch() {
      this.db.exec(\`CREATE TABLE thumb_drift_scores (
        id TEXT PRIMARY KEY NOT NULL,
        name TEXT NOT NULL ${tagRule},
        car TEXT NOT NULL,
        score INTEGER NOT NULL,
        distance REAL NOT NULL,
        scrapes INTEGER NOT NULL,
        kisses INTEGER NOT NULL,
        near_misses INTEGER NOT NULL,
        ${hasAngle ? "angle_points INTEGER NOT NULL DEFAULT 0 CHECK (angle_points >= 0)," : ""}
        drift_seconds REAL NOT NULL,
        wet_drift_seconds REAL NOT NULL,
        freight_passes INTEGER NOT NULL,
        patrol_clears INTEGER NOT NULL,
        played_seconds REAL NOT NULL,
        reason TEXT NOT NULL,
        created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
      ) STRICT\`);
      this.db.exec("CREATE INDEX thumb_drift_scores_rank ON thumb_drift_scores (score DESC, distance DESC, created_at ASC, id ASC)");
      this.db.exec("INSERT INTO thumb_drift_scores VALUES (?, ?, ?, ?, ?, ?, ?, ?, ${hasAngle ? "?, " : ""}?, ?, ?, ?, ?, ?, ?)",
        "1".repeat(64), "${originalTag}", "Sable 180", 1000, 930, 3, 2, 1, ${hasAngle ? "24, " : ""}12.4, 5.1, 1, 0, 29,
        "Hard wall impact", "2026-01-02T03:04:05.000Z");
      return new Response(null, { status: 204 });
    }
  }
  export function handleThumbDriftScores(request, namespace) {
    return namespace.get(namespace.idFromName("thumb-drift-scores-v1")).fetch(request.url);
  }
`;
};

async function makeRuntime(directory, legacy) {
  const source = legacy ? legacySchemaFixture(legacy) : await readFile(workerSource, "utf8");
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
    for (const name of ["SaBLE", "", "   ", "ABCDEF", "A\n", "A\tB", "A\u0000B", "Ａ"]) {
      assert.equal((await post(runtime, { name, replay: "first" })).status, 400, JSON.stringify(name));
    }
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

    const result = await post(runtime, { name: "SABLE", replay: "first", score: 900000, longestDriftTicks: 900000 });
    assert.equal(result.status, 200);
    const { entry } = await result.json();
    assert.equal(entry.score, 1000);
    assert.equal(entry.nearMisses, 1);
    assert.equal(entry.scrapes, 3);
    assert.equal(entry.anglePoints, 0);
    assert.equal(entry.longestDriftTicks, 960);
    assert.ok(Number.isFinite(Date.parse(entry.createdAt)));
    const duplicate = await post(runtime, { name: "OTHER", replay: "first-again" });
    assert.deepEqual(await duplicate.json(), { entry });
    assert.equal((await post(runtime, { name: "7", replay: "second" })).status, 200);
    const offroader = await post(runtime, { name: "D R!-", replay: "third" });
    assert.equal(offroader.status, 200);
    assert.equal((await offroader.json()).entry.car,"Dunham 66");
    await runtime.dispose();
    runtime = undefined;

    runtime = await makeRuntime(directory);
    const reopened = await runtime.dispatchFetch(scoreUrl);
    const { entries } = await reopened.json();
    assert.equal(entries[0].car,"Dunham 66");
    assert.deepEqual(entries.map(({ name, score, distance, anglePoints }) => [name, score, distance, anglePoints]), [
      ["D R!-", 1200, 1090, 47],
      ["7", 1200, 1020, 18],
      ["SABLE", 1000, 930, 0],
    ]);
  } finally {
    await runtime?.dispose();
    if (dirname(directory) === tempRoot && basename(directory).startsWith("td-score-sqlite-")) {
      await rm(directory, { recursive: true, force: true });
    }
  }
});

for (const legacy of ["before-angle","with-angle","short-tags"]) test(`Preserves posted scores from the ${legacy} schema and backfills a replay on resubmission`, async () => {
  const tempRoot = await realpath(tmpdir());
  const directory = await mkdtemp(join(tempRoot, "td-score-sqlite-"));
  let runtime;
  try {
    runtime = await makeRuntime(directory, legacy);
    assert.equal((await runtime.dispatchFetch(scoreUrl)).status, 204);
    await runtime.dispose();
    runtime = undefined;

    runtime = await makeRuntime(directory);
    const response = await runtime.dispatchFetch(scoreUrl);
    assert.equal(response.status, 200);
    const { entries } = await response.json();
    assert.equal(entries.length, 1);
    assert.equal(entries[0].id, "1".repeat(64));
    assert.equal(entries[0].createdAt, "2026-01-02T03:04:05.000Z");
    assert.equal(entries[0].anglePoints, legacy === "before-angle" ? 0 : 24);
    assert.equal(entries[0].score, 1000);
    assert.equal(entries[0].name, legacy === "short-tags" ? "A! 7" : "SABLE");
    assert.equal(entries[0].longestDriftTicks, null);
    const opening = await runtime.dispatchFetch(scoreUrl + "?board=longestDrift");
    assert.deepEqual((await opening.json()).entries, []);
    const duplicate = await post(runtime, { name: "OTHER", replay: "first" });
    const backfilled = { ...entries[0], longestDriftTicks: 960 };
    assert.deepEqual(await duplicate.json(), { entry: backfilled });
    const driftBoard = await runtime.dispatchFetch(scoreUrl + "?board=longestDrift");
    assert.deepEqual((await driftBoard.json()).entries, [backfilled]);
    const symbolOnly = await post(runtime, { name: "!", replay: "second" });
    assert.equal(symbolOnly.status, 200);
    assert.equal((await symbolOnly.json()).entry.name, "!");
    const posted = await post(runtime, { name: " Z ? ", replay: "third" });
    assert.equal(posted.status, 200);
    const latest = await runtime.dispatchFetch(scoreUrl);
    const board = await latest.json();
    assert.deepEqual(board.entries.map(entry=>entry.name), [" Z ? ", "!", entries[0].name]);
    assert.equal(board.entries[0].anglePoints, 47);
  } finally {
    await runtime?.dispose();
    if (dirname(directory) === tempRoot && basename(directory).startsWith("td-score-sqlite-")) {
      await rm(directory, { recursive: true, force: true });
    }
  }
});

test("Summary and full boards grade all saved replays by their selected metric", async () => {
  const runtime = await makeRuntime();
  try {
    const names = entries => entries.map(entry => entry.name);
    for (const [name, replay] of [["ONE","first"],["TWO","second"],["THREE","third"],["FAR","far"]]) {
      assert.equal((await post(runtime, { name, replay })).status, 200);
    }
    for (let i = 0; i < 50; i++) {
      const result = await post(runtime, { name: "LAP", replay: `lap-${String(i).padStart(2,"0")}` });
      assert.equal(result.status, 200);
    }
    const summary = await runtime.dispatchFetch(scoreUrl + "?boards=top");
    assert.equal(summary.status, 200);
    const { entries, boards, canSubmit } = await summary.json();
    assert.equal(canSubmit, true);
    assert.deepEqual(entries, boards.score);
    const expected = {
      distance: ["FAR","THREE","TWO","ONE","LAP"],
      score: ["THREE","TWO","ONE","FAR","LAP"],
      longestDrift: ["ONE","THREE","FAR"],
      nearMisses: ["TWO","THREE","ONE"],
      kisses: ["THREE","TWO","ONE"],
      wetDrift: ["ONE","THREE","FAR"],
      deepDrift: ["THREE","TWO","FAR"],
    };
    assert.deepEqual(Object.fromEntries(Object.entries(boards).map(([board, rows]) => [board, names(rows)])), expected);
    for (const [board, top] of Object.entries(boards)) {
      const full = await runtime.dispatchFetch(scoreUrl + "?board=" + board);
      assert.equal(full.status, 200);
      const { entries } = await full.json();
      assert.deepEqual(entries.slice(0, 5), top);
      assert.equal(entries.length, board === "score" || board === "distance" ? 50 : top.length);
    }
    assert.equal((await runtime.dispatchFetch(scoreUrl + "?board=__proto__")).status, 400);
  } finally {
    await runtime.dispose();
  }
});
