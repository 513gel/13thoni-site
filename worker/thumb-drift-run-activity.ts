export const KOWAN_RUN_ACTIVITY_PATH = "/thumb-drift/api/run-start";
export const KOWAN_RUN_REPORT_PATH = "/thumb-drift/api/run-activity";
const dayMs = 24 * 60 * 60 * 1000;
const modeNames = ["endless", "expressway", "daily"] as const;
type Mode = (typeof modeNames)[number];
type RunStart = { mode: Mode; browser: string | null };
type RateLimiter = { limit(options: { key: string }): Promise<{ success: boolean }> };
type CountRow = { runs: number; browsers: number };

function respond(status: number, headers: Record<string, string> = {}): Response {
  return new Response(null, { status, headers: { "Cache-Control": "no-store", ...headers } });
}

async function hexDigest(value: string): Promise<string> {
  const bytes = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return [...new Uint8Array(bytes)].map(byte => byte.toString(16).padStart(2, "0")).join("");
}

async function ownerAuthorized(request: Request, expected?: string): Promise<boolean> {
  const key = request.headers.get("Authorization")?.match(/^Bearer ([a-f0-9]{64})$/)?.[1];
  if (!key || !expected || !/^[a-f0-9]{64}$/.test(expected)) return false;
  const digest = await hexDigest(key);
  let diff = 0;
  for (let index = 0; index < digest.length; index++) diff |= digest.charCodeAt(index) ^ expected.charCodeAt(index);
  return diff === 0;
}

async function readRunStart(request: Request): Promise<RunStart | null> {
  if (Number(request.headers.get("Content-Length")) > 128 || !request.body) return null;
  const reader = request.body.getReader();
  const bytes = new Uint8Array(128);
  let length = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      if (length + value.byteLength > bytes.length) {
        await reader.cancel();
        return null;
      }
      bytes.set(value, length);
      length += value.byteLength;
    }
    const data: Partial<RunStart> = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes.subarray(0, length)));
    if (!data || !data.mode || !modeNames.includes(data.mode) ||
        (data.browser !== null && (typeof data.browser !== "string" || !/^[a-f0-9]{32}$/.test(data.browser))) ||
        Object.keys(data).length !== 2) return null;
    return { mode: data.mode, browser: data.browser };
  } catch {
    return null;
  } finally {
    reader.releaseLock();
  }
}

export async function handleKowanRunActivity(
  request: Request, store?: DurableObjectNamespace, limiter?: RateLimiter, reportKeyHash?: string,
): Promise<Response> {
  const url = new URL(request.url);
  try {
    if (url.pathname === KOWAN_RUN_REPORT_PATH) {
      if (request.method !== "GET" || !await ownerAuthorized(request, reportKeyHash)) return respond(404);
      if (!store) return respond(503);
      const days = Number(url.searchParams.get("days") ?? 30);
      if (!Number.isInteger(days) || days < 1 || days > 90) return respond(400);
      const data = store.get(store.idFromName("kowan-run-activity-v1"));
      return await data.fetch("https://run-activity.internal/report?days=" + days);
    }

    if (request.method !== "POST") return respond(405, { Allow: "POST" });
    const fetchSite = request.headers.get("Sec-Fetch-Site");
    if (request.headers.get("Origin") !== url.origin || (fetchSite && fetchSite !== "same-origin")) return respond(403);
    if (request.headers.get("Sec-GPC") === "1" || request.headers.get("DNT") === "1") return respond(204);
    if (request.headers.get("Content-Type")?.split(";", 1)[0].trim().toLowerCase() !== "application/json") return respond(415);
    if (!store || !limiter) return respond(503);
    const start = await readRunStart(request);
    if (!start) return respond(400);
    const { success } = await limiter.limit({ key: request.headers.get("CF-Connecting-IP") ?? "unknown" });
    if (!success) return respond(429, { "Retry-After": "60" });
    const data = store.get(store.idFromName("kowan-run-activity-v1"));
    return await data.fetch("https://run-activity.internal/start", {
      method: "POST",
      body: JSON.stringify({ mode: start.mode, browser: start.browser ? await hexDigest(start.browser) : "" }),
    });
  } catch {
    return respond(503);
  }
}

export class KowanRunActivity {
  private readonly sql: SqlStorage;
  private lastPrunedDay = "";

  constructor(state: DurableObjectState) {
    this.sql = state.storage.sql;
    this.sql.exec("CREATE TABLE IF NOT EXISTS activity (day TEXT NOT NULL, browser TEXT NOT NULL, mode TEXT NOT NULL, runs INTEGER NOT NULL, PRIMARY KEY (day, browser, mode))");
  }

  async fetch(request: Request): Promise<Response> {
    const url = new URL(request.url);
    const now = Date.now();
    const dayAt = (offset: number) => new Date(now - offset * dayMs).toISOString().slice(0, 10);
    const today = dayAt(0);
    if (today !== this.lastPrunedDay) {
      this.sql.exec("DELETE FROM activity WHERE day < ?", dayAt(89));
      this.lastPrunedDay = today;
    }
    if (request.method === "POST" && url.pathname === "/start") {
      const { mode, browser } = await request.json<{ mode: Mode; browser: string }>();
      this.sql.exec("INSERT INTO activity (day, browser, mode, runs) VALUES (?, ?, ?, 1) ON CONFLICT (day, browser, mode) DO UPDATE SET runs = runs + 1", today, browser, mode);
      return respond(204);
    }
    if (request.method === "GET" && url.pathname === "/report") {
      const days = Number(url.searchParams.get("days"));
      const from = dayAt(days - 1);
      const totals = "COALESCE(SUM(runs), 0) AS runs, COUNT(DISTINCT NULLIF(browser, '')) AS browsers";
      const total = this.sql.exec<CountRow>("SELECT " + totals + " FROM activity WHERE day >= ?", from).one();
      const modes = this.sql.exec<CountRow & { mode: Mode }>("SELECT mode, " + totals + " FROM activity WHERE day >= ? GROUP BY mode", from).toArray();
      const daily = this.sql.exec<CountRow & { day: string }>("SELECT day, " + totals + " FROM activity WHERE day >= ? GROUP BY day ORDER BY day DESC", from).toArray();
      return Response.json({ from, through: today, total, modes, daily }, {
        headers: { "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" },
      });
    }
    return respond(404);
  }
}
