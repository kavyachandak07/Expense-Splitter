import { useEffect, useState } from "react";
import { loadPicture } from "../api/client.js";

// Shows a picture from the backend, or `fallback` while loading or if there is none.
export default function Picture({ path, alt = "", fallback = null, className }) {
  const [loaded, setLoaded] = useState({ path: null, url: null });

  useEffect(() => {
    if (!path) return;
    let cancelled = false;
    loadPicture(path).then(
      (url) => !cancelled && setLoaded({ path, url }),
      () => {}
    );
    return () => {
      cancelled = true;
    };
  }, [path]);

  return path && loaded.path === path ? <img className={className} src={loaded.url} alt={alt} /> : fallback;
}
