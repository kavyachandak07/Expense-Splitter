import { getAccessToken, refreshSession } from "./http";

const BASE = `${import.meta.env.VITE_API_URL || ""}/api`;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const emit = (detail) => window.dispatchEvent(new CustomEvent("realtime", { detail }));
const status = (online) => window.dispatchEvent(new CustomEvent("realtime-status", { detail: { online } }));

export function startRealtime() {
  let stopped = false;
  let controller = null;
  let retry = 1000;
  let connectedBefore = false;

  const open = () =>
    fetch(`${BASE}/events`, {
      credentials: "include",
      headers: { Authorization: `Bearer ${getAccessToken()}`, Accept: "text/event-stream" },
      signal: controller.signal,
    });

  async function readStream(body) {
    const reader = body.getReader();
    const decoder = new TextDecoder();
    let buffer = "";
    for (;;) {
      const { value, done } = await reader.read();
      if (done) return;
      buffer += decoder.decode(value, { stream: true });
      let end;
      while ((end = buffer.indexOf("\n\n")) !== -1) {
        const block = buffer.slice(0, end);
        buffer = buffer.slice(end + 2);
        const event = /^event: (.+)$/m.exec(block)?.[1];
        const data = /^data: (.*)$/m.exec(block)?.[1];
        if (event === "change" && data) {
          try {
            emit(JSON.parse(data));
          } catch {

          }
        }
      }
    }
  }

  async function loop() {
    while (!stopped) {
      controller = new AbortController();
      try {
        let res = await open();
        if (res.status === 401) {
          await refreshSession();
          res = await open();
        }
        if (!res.ok || !res.body) throw new Error(`events ${res.status}`);
        retry = 1000;
        status(true);
        if (connectedBefore) emit({ type: "resync" });
        connectedBefore = true;
        await readStream(res.body);
      } catch {

      }
      if (stopped) return;
      status(false);
      await sleep(retry);
      retry = Math.min(retry * 2, 15000);
    }
  }

  const onVisible = () => document.visibilityState === "visible" && emit({ type: "resync" });
  document.addEventListener("visibilitychange", onVisible);
  window.addEventListener("online", onVisible);

  loop();
  return () => {
    stopped = true;
    controller?.abort();
    document.removeEventListener("visibilitychange", onVisible);
    window.removeEventListener("online", onVisible);
  };
}