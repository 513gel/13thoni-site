import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import test from "node:test";

async function request(pathname, init = {}) {
  const workerUrl = new URL("../dist/server/index.js", import.meta.url);
  workerUrl.searchParams.set("test", `${process.pid}-${Date.now()}-${Math.random()}`);
  const { default: worker } = await import(workerUrl.href);

  return worker.fetch(
    new Request(`http://localhost${pathname}`, { headers: { accept: "text/html", ...(init.headers ?? {}) }, ...init }),
    {
      REVIEW_PIN: "2468",
      REVIEW_ACCESS_TOKEN: "test-review-access-token",
      ASSETS: {
        fetch: async (assetRequest) => {
          const rawPath = new URL(assetRequest.url).pathname.replace(/^\//, "");
          const path = rawPath.endsWith("/") ? `${rawPath}index.html` : rawPath;
          try {
            const body = await readFile(new URL(`../dist/client/${path}`, import.meta.url));
            return new Response(body, { headers: { "content-type": "text/html; charset=utf-8" } });
          } catch {
            return new Response("Not found", { status: 404 });
          }
        },
      },
    },
    { waitUntil() {}, passThroughOnException() {} },
  );
}

test("serves the approved library homepage without mockup controls", async () => {
  const response = await request("/");
  assert.equal(response.status, 200);
  const html = await response.text();
  assert.match(html, /13th Oni — Games &amp; Apps/i);
  for(const route of ['MOTTLE','PIXEL-FORGE','GLYPHSHIFT','null-hand','thumb-drift','games/retake'])assert.ok(html.includes(`href="https://13thoni.com/${route}/"`),route);
  assert.match(html, /waterwayworkbook\.com/);
  assert.match(html, /data-published="true"/);
  assert.match(html, /<base href="\/library\/releases\/[a-f0-9]{16}\/">/);
  assert.doesNotMatch(html, /Dashboard studies|border-studies|study-bar|Local mockup|\/original\//);
  assert.doesNotMatch(html, /href="\/(FORMATKILLER|RHYTHMGRID|BASSLIQUID|LOOPFORGE)\//i);
  assert.match(html, /RENDER VAULT/);
  assert.doesNotMatch(html, /open\.spotify\.com/i);
});

test("serves Kōwan Drift at the existing game link with its approved share artwork", async () => {
  const redirect = await request("/thumb-drift");
  assert.equal(redirect.status, 308);
  assert.equal(redirect.headers.get("location"), "http://localhost/thumb-drift/");

  const response = await request("/thumb-drift/");
  assert.equal(response.status, 200);
  assert.match(response.headers.get("content-type") ?? "", /^text\/html\b/i);
  const html = Buffer.from(await response.arrayBuffer());
  const head = html.toString("utf8",0,2048);
  assert.match(head, /<title>Kōwan Drift \| Arcade Drift Game<\/title>/);
  assert.match(head, /"alternateName":"Kowan Drift"/);
  assert.match(head, /<link rel="canonical" href="https:\/\/13thoni\.com\/thumb-drift\/">/);
  assert.match(head, /<meta property="og:image" content="https:\/\/13thoni\.com\/thumb-drift\/kowan-drift-logo\.png">/);
  assert.ok(html.equals(await readFile(new URL("../public/thumb-drift/index.html", import.meta.url))));

  const shareArt = await request("/thumb-drift/kowan-drift-logo.png");
  assert.equal(shareArt.status, 200);
  const png = Buffer.from(await shareArt.arrayBuffer());
  assert.ok(png.equals(await readFile(new URL("../public/thumb-drift/kowan-drift-logo.png", import.meta.url))));
});

test("serves NULL HAND and its game data on the terminal origin", async () => {
  const redirect = await request("/null-hand");
  assert.equal(redirect.status, 308);
  assert.equal(redirect.headers.get("location"), "http://localhost/null-hand/");

  const response = await request("/null-hand/");
  assert.equal(response.status, 200);
  const html = await response.text();
  assert.match(html, /<title>NULL HAND \| 13th Oni<\/title>/);
  const script = html.match(/<script src="(releases\/[a-f0-9]+\/index\.js)">/);
  assert.ok(script, "the browser loads the hosted Godot engine from a versioned path");
  const release = "/null-hand/" + script[1].slice(0, -".js".length);
  const engine = await request(release + ".wasm.gz");
  assert.equal(engine.status, 200);
  assert.deepEqual(new Uint8Array(await engine.arrayBuffer()).slice(0, 2), new Uint8Array([0x1f, 0x8b]));
  const pack = await request(release + ".pck");
  assert.equal(pack.status, 200);
  assert.equal(new TextDecoder().decode(new Uint8Array(await pack.arrayBuffer()).slice(0, 4)), "GDPC");
});

test("serves the full-bleed Retake 1.4.1 release without an app shell or iframe", async () => {
  const redirect = await request("/games/retake?touch=1&library=http%3A%2F%2F127.0.0.1%3A59994%2F%23deck");
  assert.equal(redirect.status, 308);
  assert.equal(redirect.headers.get("location"), "http://localhost/games/retake/?touch=1&library=http%3A%2F%2F127.0.0.1%3A59994%2F%23deck");
  const response = await request("/games/retake/");
  assert.equal(response.status, 200);
  assert.match(response.headers.get("content-type") ?? "", /^text\/html\b/i);
  const payload = Buffer.from(await response.arrayBuffer());
  assert.equal(createHash("sha256").update(payload).digest("hex"), "5c9de595e7f8a3c6382c7628b7f1843ab6e43b1206561d009766b6b955c24304");
  assert.ok(payload.equals(await readFile(new URL("../public/games/retake/index.html", import.meta.url))));
  assert.match(payload.toString(), /<title>Retake — Skate filming game<\/title>/);
  assert.doesNotMatch(payload.toString(), /<iframe\b/i);
});

test("hosts Retake's original card trailer, poster and logo intact", async () => {
  const assets = {
    "retake-portrait.webm": "ec30e3b5334aec7725154e72c539aac2ef908690c1ffbc6a970e4159e34f6c99",
    "retake-portrait.mp4": "709ecfb841459c170be306c7c1ff4d314a3c8475eee8d42ecac3353117540fd2",
    "retake-portrait.png": "8fefe2c5cba9dfbcecea7a2e9957dc443d498411542f4cb3e1c4bda11228d290",
    "retake-logo.png": "ef0fe17f0572ad313b70dc8bfc063b8e1be7ac03cff0be4df5cee799b741b9e5",
    "retake-logo.svg": "3dbfabd64e1655454b0f48a96a15c896603bcacacfece81c62240688cb3559ef",
  };
  for (const [name, expected] of Object.entries(assets)) {
    const response = await request("/games/retake/card/" + name);
    assert.equal(response.status, 200, name);
    assert.equal(createHash("sha256").update(Buffer.from(await response.arrayBuffer())).digest("hex"), expected, name);
  }
});

test("keeps the private review drop in app Start menus but out of the public library", async () => {
  const taskbar=await readFile(new URL("../public/13os-taskbar.js", import.meta.url), "utf8");
  const home=await (await request('/')).text();
  assert.doesNotMatch(home, /REVIEW DROP|5c881e9e710d4aa0b92d/);
  assert.match(taskbar, /REVIEW DROP \/\/ LOCKED/);
});

test("library release assets match their manifest and contain only approved media", async()=>{
  const manifest=JSON.parse(await readFile(new URL('../public/library/release.json',import.meta.url),'utf8'));
  assert.equal(manifest.titles.length,7);
  for(const file of manifest.files){
    const response=await request('/library/'+file.path);
    assert.equal(response.status,200,file.path);
    const payload=Buffer.from(await response.arrayBuffer());
    assert.equal(payload.length,file.bytes);
    assert.equal(createHash('sha256').update(payload).digest('hex'),file.sha256,file.path);
    assert.doesNotMatch(file.path,/incoming|high\.gif|review-drop/);
  }
  const prefix=`../public/library/releases/${manifest.version}/`;
  const css=await readFile(new URL(prefix+'stacked-deck.css',import.meta.url),'utf8');
  assert.match(css,/height:5px.*var\(--trim-color\)/);
  assert.match(css,/left:62\.5%/);
  const js=await readFile(new URL(prefix+'mockups.js',import.meta.url),'utf8');
  assert.doesNotMatch(js,/\/api\/media|mountBorderStudy/);
  assert.match(js,/oni-boot-seen/);
});

test("serves the private review drop only at its direct unlisted route", async () => {
  const response = await request("/r/5c881e9e710d4aa0b92d");
  assert.equal(response.status, 200);
  const html = await response.text();
  assert.match(html, /REVIEW DROP/i);
  assert.match(html, /noindex, nofollow/i);
  assert.doesNotMatch(html, /MOTTLE|PIXEL FORGE|GLYPHSHIFT/i);
});

test("requires the review PIN before serving the manifest or review media", async () => {
  const blocked = await request("/review-drop/manifest.json");
  assert.equal(blocked.status, 401);

  const rejected = await request("/api/review-unlock", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ pin: "0000" }) });
  assert.equal(rejected.status, 401);

  const unlocked = await request("/api/review-unlock", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ pin: "2468" }) });
  assert.equal(unlocked.status, 204);
  const cookie = unlocked.headers.get("set-cookie");
  assert.match(cookie ?? "", /HttpOnly; Secure; SameSite=Lax/i);

  const manifest = await request("/review-drop/manifest.json", { headers: { cookie: "oni_review_access=test-review-access-token" } });
  assert.equal(manifest.status, 200);
  assert.equal(manifest.headers.get("cache-control"), "private, no-store");
});

test("serves the bundled Mottle application at /MOTTLE/", async () => {
  const response = await request("/MOTTLE/");
  assert.equal(response.status, 200);
  assert.match(response.headers.get("content-type") ?? "", /^text\/html\b/i);
  const html = await response.text();
  assert.match(html, /<title>MOTTLE<\/title>/i);
  assert.ok(html.length > 500_000, "expected the complete self-contained Mottle build");
  assert.match(html, /13os-taskbar\.js/i);
});

test("normalizes /MOTTLE to its canonical trailing-slash URL", async () => {
  const response = await request("/MOTTLE");
  assert.equal(response.status, 308);
  assert.equal(response.headers.get("location"), "http://localhost/MOTTLE/");
});

test("serves Pixel Forge as a local 13OS application", async () => {
  const response = await request("/PIXEL-FORGE/");
  assert.equal(response.status, 200);
  const html = await response.text();
  assert.match(html, /13OS \/\/ PIXEL\s*<b>FORGE<\/b>/i);
  assert.match(html, /CANVAS PROTOCOL/i);
  assert.match(html, /id="canvasSize"/i);
  assert.match(html, /function setCanvasSize/i);
  assert.match(html, /class="workspace"/i);
  assert.match(html, /class="inspector"/i);
  assert.match(html, /CONTROL SURFACE/i);
  assert.match(html, /175\s*×\s*175\s*\/\/\s*DETAIL\s*350/i);
  assert.match(html, /70\s*×\s*70\s*\/\/\s*CHUNKY\s*350/i);
  assert.match(html, /id="exportScale"/i);
  assert.match(html, /id="autoMatte"/i);
  assert.match(html, /id="batchFiles"/i);
  assert.match(html, /id="batchExport"/i);
  assert.match(html, /id="exportSilhouette"/i);
  assert.match(html, /13os-taskbar\.js/i);
});

test("normalizes /PIXEL-FORGE to its canonical trailing-slash URL", async () => {
  const response = await request("/PIXEL-FORGE");
  assert.equal(response.status, 308);
  assert.equal(response.headers.get("location"), "http://localhost/PIXEL-FORGE/");
});

test("serves Glyphshift from the terminal toolchain", async () => {
  const response = await request("/GLYPHSHIFT/");
  assert.equal(response.status, 200);
  const html = await response.text();
  assert.match(html, /GLYPHSHIFT/i);
  assert.match(html, /13os-taskbar\.js/i);
});

test("normalizes /GLYPHSHIFT to its canonical trailing-slash URL", async () => {
  const response = await request("/GLYPHSHIFT");
  assert.equal(response.status, 308);
  assert.equal(response.headers.get("location"), "http://localhost/GLYPHSHIFT/");
});

for (const { slug, title } of [
  { slug: "FORMATKILLER", title: "FORMATKILLER" },
  { slug: "RHYTHMGRID", title: "RHYTHMGRID" },
  { slug: "LOOPFORGE", title: "LOOPFORGE" },
]) {
  test("serves "+slug+" from its sealed release bundle", async () => {
    const response = await request("/"+slug+"/");
    assert.equal(response.status, 200);
    const html = await response.text();
    assert.match(html, new RegExp(title, "i"));
    assert.match(html, /13os-taskbar\.js/i);
  });

  test("normalizes /"+slug+" to its canonical trailing-slash URL", async () => {
    const response = await request("/"+slug);
    assert.equal(response.status, 308);
    assert.equal(response.headers.get("location"), "http://localhost/"+slug+"/");
  });
}

test("ships the Mottle source as a public deployment asset", async () => {
  const html = await readFile(new URL("../public/MOTTLE/index.html", import.meta.url), "utf8");
  assert.match(html, /<title>MOTTLE<\/title>/i);
  assert.ok(html.length > 500_000);
  assert.match(html, /page:5, sel:"#temporalAdd,#previewBtn"/);
  assert.match(html, /page:7, sel:"#catModeRow,#catModeToggle"/);
  assert.match(html, /function obReveal\(el,done\)/);
  assert.match(html, /page\.scrollTop=Math\.max\(0,centered\)/);
  assert.match(html, /<option value="paint">Painted selection<\/option>/);
  assert.match(html, /function paintMaskAlpha\(/);
  assert.match(html, /Draw on preview/);
  assert.match(html, /appendPaintMaskControls\(details,mask,"temporal"/);
  assert.match(html, /appendPaintMaskControls\(card\.querySelector\('details\.op-section:last-of-type'\),mask,"effect"/);
});
