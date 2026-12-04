import { verifyReplay } from "./thumb-drift-replay.mjs";

type RateLimiter = { limit(options: { key: string }): Promise<{ success: boolean }> };
type VerifiedRun = NonNullable<Awaited<ReturnType<typeof verifyReplay>>>;
type Entry = Omit<VerifiedRun, "name" | "longestDriftTicks"> & {
  name: string; createdAt: string; longestDriftTicks: number | null;
};

const BODY_LIMIT = 64 * 1024;
const BOARD_SIZE = 50;
const SUMMARY_SIZE = 5;
const TAG_CHARACTERS = "A-Z0-9 !?.+_@#&*-";
const INVALID_TAG_CHARACTER = new RegExp(`[^${TAG_CHARACTERS}]`);
const RANK_COLUMNS = {
  distance: "distance",
  score: "score",
  longestDrift: "longest_drift_ticks",
  nearMisses: "near_misses",
  kisses: "kisses",
  wetDrift: "wet_drift_seconds",
  deepDrift: "angle_points",
} as const;
type Board = keyof typeof RANK_COLUMNS;
const BOARDS = Object.keys(RANK_COLUMNS) as Board[];
const LONGEST_DRIFT_COLUMN = "longest_drift_ticks INTEGER CHECK (longest_drift_ticks >= 0)";
const SCORE_STORAGE_COLUMNS = [
  "id", "name", "car", "score", "distance", "scrapes", "kisses", "near_misses", "angle_points",
  "drift_seconds", "longest_drift_ticks", "wet_drift_seconds", "freight_passes", "patrol_clears",
  "played_seconds", "reason", "created_at",
];
const SCORE_COLUMNS = `id, name, CASE car WHEN 'Ridgeback X4' THEN 'Dunham 66' ELSE car END AS car,
  score, distance, scrapes, kisses,
  near_misses AS nearMisses, angle_points AS anglePoints, drift_seconds AS driftSeconds,
  longest_drift_ticks AS longestDriftTicks, wet_drift_seconds AS wetDriftSeconds,
  freight_passes AS freightPasses, patrol_clears AS patrolClears, played_seconds AS playedSeconds,
  reason, created_at AS createdAt`;

const SCORE_TABLE = `
  CREATE TABLE thumb_drift_scores (
    id TEXT PRIMARY KEY NOT NULL CHECK (length(id) = 64 AND id NOT GLOB '*[^0-9a-f]*'),
    name TEXT NOT NULL CONSTRAINT allowed_public_tag CHECK (
      length(name) BETWEEN 1 AND 5 AND trim(name) <> '' AND instr(name, char(0)) = 0 AND name NOT GLOB '*[^${TAG_CHARACTERS}]*'
    ),
    car TEXT NOT NULL,
    score INTEGER NOT NULL CHECK (score >= 0),
    distance REAL NOT NULL CHECK (distance >= 0),
    scrapes INTEGER NOT NULL CHECK (scrapes >= 0),
    kisses INTEGER NOT NULL CHECK (kisses >= 0),
    near_misses INTEGER NOT NULL CHECK (near_misses >= 0),
    angle_points INTEGER NOT NULL DEFAULT 0 CHECK (angle_points >= 0),
    drift_seconds REAL NOT NULL CHECK (drift_seconds >= 0),
    ${LONGEST_DRIFT_COLUMN},
    wet_drift_seconds REAL NOT NULL CHECK (wet_drift_seconds >= 0),
    freight_passes INTEGER NOT NULL CHECK (freight_passes >= 0),
    patrol_clears INTEGER NOT NULL CHECK (patrol_clears >= 0),
    played_seconds REAL NOT NULL CHECK (played_seconds >= 0),
    reason TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
  ) STRICT;`;

const RANKINGS = Object.fromEntries(BOARDS.map(board => {
  const column = RANK_COLUMNS[board];
  const tieBreak = board === "distance" ? "score" : "distance";
  return [board, {
    index: board === "score" ? "thumb_drift_scores_rank" : `thumb_drift_scores_rank_${column}`,
    filter: board === "score" || board === "distance" ? "" : `WHERE ${column} > 0`,
    order: `${column} DESC, ${tieBreak} DESC, created_at ASC, id ASC`,
  }];
}));

function openScoreStorage(state: DurableObjectState): SqlStorage {
  const db = state.storage.sql;
  const [table] = db.exec<{ sql: string }>(
    "SELECT sql FROM sqlite_schema WHERE type = 'table' AND name = 'thumb_drift_scores'",
  ).toArray();
  const hasShortTags = table?.sql.includes("CONSTRAINT allowed_public_tag");
  const columns = new Set(table
    ? db.exec<{ name: string }>("PRAGMA table_info(thumb_drift_scores)").toArray().map(column => column.name)
    : []);
  if (hasShortTags && columns.has("longest_drift_ticks")) return db;

  state.storage.transactionSync(() => {
    if (!table) {
      db.exec(SCORE_TABLE);
    } else if (hasShortTags) {
      db.exec(`ALTER TABLE thumb_drift_scores ADD COLUMN ${LONGEST_DRIFT_COLUMN}`);
    } else {
      const saveColumns = SCORE_STORAGE_COLUMNS.join(", ");
      const readColumns = SCORE_STORAGE_COLUMNS.map(column => {
        if (column === "angle_points" && !columns.has(column)) return "0";
        if (column === "longest_drift_ticks" && !columns.has(column)) return "NULL";
        return column;
      }).join(", ");
      db.exec("ALTER TABLE thumb_drift_scores RENAME TO thumb_drift_scores_legacy");
      db.exec(SCORE_TABLE);
      db.exec(`INSERT INTO thumb_drift_scores (${saveColumns}) SELECT ${readColumns} FROM thumb_drift_scores_legacy`);
      db.exec("DROP TABLE thumb_drift_scores_legacy");
    }
    for (const { index, order, filter } of Object.values(RANKINGS)) {
      db.exec(`CREATE INDEX IF NOT EXISTS ${index} ON thumb_drift_scores (${order}) ${filter}`);
    }
  });
  return db;
}

function json(value: unknown, status = 200, headers: Record<string, string> = {}): Response {
  return Response.json(value, {
    status,
    headers: { "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff", ...headers },
  });
}

async function readSubmission(request: Request): Promise<unknown> {
  if (Number(request.headers.get("content-length")) > BODY_LIMIT) {
    return json({ error: "This run is too large to post." }, 413);
  }
  if (!request.body) return json({ error: "Enter your name and include a run." }, 400);

  const bytes = new Uint8Array(BODY_LIMIT);
  const reader = request.body.getReader();
  let length = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (value.byteLength > BODY_LIMIT - length) {
        await reader.cancel().catch(() => {});
        return json({ error: "This run is too large to post." }, 413);
      }
      bytes.set(value, length);
      length += value.byteLength;
    }
    return JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes.subarray(0, length))) as unknown;
  } catch {
    return json({ error: "The score submission couldn’t be read." }, 400);
  } finally {
    reader.releaseLock();
  }
}

export class ThumbDriftScores {
  private readonly db: SqlStorage;

  constructor(state: DurableObjectState) {
    this.db = openScoreStorage(state);
  }

  private entries(board: Board, limit: number): Entry[] {
    const { filter, order } = RANKINGS[board];
    return this.db.exec<Entry>(`SELECT ${SCORE_COLUMNS} FROM thumb_drift_scores
      ${filter} ORDER BY ${order} LIMIT ?`, limit).toArray();
  }

  async fetch(request: Request): Promise<Response> {
    try {
      if (request.method === "GET") {
        const query = new URL(request.url).searchParams;
        if (query.get("boards") === "top") {
          const boards = Object.fromEntries(BOARDS.map(board => [board, this.entries(board, SUMMARY_SIZE)]));
          return json({ entries: boards.score, boards, canSubmit: true });
        }
        const board = query.get("board") ?? "score";
        if (!Object.hasOwn(RANK_COLUMNS, board)) return json({ error: "This leaderboard is unavailable." }, 400);
        return json({ entries: this.entries(board as Board, BOARD_SIZE), canSubmit: true });
      }
      if (request.method !== "POST") {
        return json({ error: "This method is unavailable." }, 405, { Allow: "GET, POST" });
      }
      const { name, replay } = await request.json() as { name: string; replay: unknown };
      const run = await verifyReplay(replay);
      if (!run) return json({ error: "This run couldn’t be verified." }, 422);

      this.db.exec(`INSERT INTO thumb_drift_scores (
        id, name, car, score, distance, scrapes, kisses, near_misses, angle_points, drift_seconds,
        longest_drift_ticks, wet_drift_seconds, freight_passes, patrol_clears, played_seconds, reason
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT(id) DO UPDATE
      SET longest_drift_ticks = excluded.longest_drift_ticks
      WHERE thumb_drift_scores.longest_drift_ticks IS NULL AND excluded.longest_drift_ticks IS NOT NULL`,
      run.id, name, run.car, run.score, run.distance, run.scrapes, run.kisses, run.nearMisses,
      run.anglePoints, run.driftSeconds, run.longestDriftTicks ?? null, run.wetDriftSeconds,
      run.freightPasses, run.patrolClears, run.playedSeconds, run.reason);
      const entry = this.db.exec<Entry>(
        `SELECT ${SCORE_COLUMNS} FROM thumb_drift_scores WHERE id = ?`, run.id,
      ).one();
      return json({ entry });
    } catch {
      return json({ error: "High scores are temporarily unavailable. Try again shortly." }, 503);
    }
  }
}

export async function handleThumbDriftScores(
  request: Request, namespace?: DurableObjectNamespace, limiter?: RateLimiter,
): Promise<Response> {
  const method = request.method;
  if (method !== "GET" && method !== "POST") {
    return json({ error: "This method is unavailable." }, 405, { Allow: "GET, POST" });
  }
  if (!namespace) return json({ error: "High scores are temporarily unavailable." }, 503);

  try {
    const openBoard = () => namespace.get(namespace.idFromName("thumb-drift-scores-v1"));
    if (method === "GET") {
      return await openBoard().fetch(request.url);
    }

    const origin = request.headers.get("origin");
    if (origin && origin !== new URL(request.url).origin) {
      return json({ error: "Post your run from Kōwan Drift on 13th Oni." }, 403);
    }
    const type = request.headers.get("content-type")?.split(";", 1)[0].trim().toLowerCase();
    if (type !== "application/json") return json({ error: "The score submission must be JSON." }, 415);
    if (limiter && !(await limiter.limit({ key: request.headers.get("CF-Connecting-IP") ?? "unknown" })).success) {
      return json({ error: "Too many attempts. Try posting again in a minute." }, 429, { "Retry-After": "60" });
    }

    const payload = await readSubmission(request);
    if (payload instanceof Response) return payload;
    if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
      return json({ error: "Enter your name and include a run." }, 400);
    }
    const { name, replay } = payload as { name?: unknown; replay?: unknown };
    if (typeof name !== "string" || name.length > 5 || !name.trim() || INVALID_TAG_CHARACTER.test(name)) {
      return json({ error: "Enter one to five letters, numbers, spaces, or symbols from the keypad." }, 400);
    }
    return await openBoard().fetch(request.url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name, replay }),
    });
  } catch {
    return json({ error: "High scores are temporarily unavailable. Try again shortly." }, 503);
  }
}
