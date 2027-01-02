import { useEffect, useRef } from "react";

export default function useLive(onChange, { types = ["group"], groupId } = {}) {
  const callback = useRef(onChange);
  callback.current = onChange;
  const typeKey = types.join(",");

  useEffect(() => {
    let timer;
    const handler = (e) => {
      const ev = e.detail || {};
      const hit = ev.type === "resync" || (typeKey.split(",").includes(ev.type) && (!groupId || !ev.groupId || ev.groupId === groupId));
      if (!hit) return;
      clearTimeout(timer);
      timer = setTimeout(() => callback.current(), 250);
    };
    window.addEventListener("realtime", handler);
    return () => {
      window.removeEventListener("realtime", handler);
      clearTimeout(timer);
    };
  }, [groupId, typeKey]);
}