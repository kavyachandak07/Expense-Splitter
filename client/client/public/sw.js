// Only handle navigation failures. Never store pages, API results or tokens.
self.addEventListener("fetch", event => {
  const request = event.request;
  const url = new URL(request.url);
  if (request.mode !== "navigate" || request.method !== "GET" ||
      url.origin !== self.location.origin || url.pathname.startsWith("/api/")) return;

  event.respondWith(fetch(request).catch(() => new Response(
    `<!doctype html><html lang="en"><meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <title>Kharcha Club | Offline</title>
    <body style="font:16px system-ui;background:#faf8ff;color:#1f1a4d;text-align:center;padding:20vh 18px">
    <strong style="color:#5b3fd0">Kharcha Club</strong>
    <h1>You're offline</h1><p>Reconnect to see your groups and expenses.</p>
    <a href="" style="display:inline-block;background:#5b3fd0;color:white;padding:12px 24px;border-radius:12px">Try again</a>
    </body></html>`,
    { headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" } }
  )));
});
