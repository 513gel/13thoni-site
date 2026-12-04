// Unlisted is not authentication. This page contains no answers or credentials;
// responses are kept on the respondent's device and exported by their choice.
export const SHOP_BRIEF_PATH = "/shop-brief-a478387301e21db258e2be6a6b583654";
export async function shopBrief(request: Request, assets: Fetcher): Promise<Response> {
  const url = new URL(request.url);
  const headers = new Headers({
    // Keep the host from injecting analytics into this standalone form.
    // https://developers.cloudflare.com/web-analytics/get-started/
    "Cache-Control": "no-store, no-transform",
    "X-Robots-Tag": "noindex, nofollow, noarchive",
    "Referrer-Policy": "no-referrer",
    "X-Content-Type-Options": "nosniff",
    "Content-Security-Policy": "default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self' data:; connect-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
  });
  if (request.method !== "GET" && request.method !== "HEAD") {
    headers.set("Allow", "GET, HEAD");
    return new Response("This form saves on your device. Download the JSON and send it back.", {status:405,headers});
  }
  if (url.pathname === SHOP_BRIEF_PATH) {
    url.pathname += "/";
    headers.set("Location", url.origin + url.pathname);
    return new Response(null,{status:308,headers});
  }
  // Discard query strings before static delivery. No answer travels in a URL.
  url.search = "";
  const response = await assets.fetch(new Request(url, request));
  const combined = new Headers(response.headers);
  for (const [key,value] of headers) combined.set(key,value);
  return new Response(response.body,{status:response.status,statusText:response.statusText,headers:combined});
}
