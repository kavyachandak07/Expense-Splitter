import { useRef, useState, useSyncExternalStore } from "react";
import "./install.css";

const preview = import.meta.env.DEV && new URLSearchParams(location.search).get("install");
const ios = preview === "ios" || /iPhone|iPod/.test(navigator.userAgent);
const phone = ios || preview === "android" || /Android.*Mobile/i.test(navigator.userAgent);
const standalone = matchMedia("(display-mode: standalone)");
const dismissalKey = "kc-install-dismissed";
let installed = false;
let promptEvent;
let revision = 0;
const changes = new EventTarget();

function updateInstalled(value) {
  installed = value;
  changes.dispatchEvent(new Event("change"));
}

async function checkInstallation() {
  if (!navigator.getInstalledRelatedApps || standalone.matches) return;
  const current = ++revision;
  try {
    const apps = await navigator.getInstalledRelatedApps();
    if (current !== revision) return;
    updateInstalled(apps.some(app => app.platform === "webapp" &&
      new URL(app.url, location.origin).href === location.origin + "/manifest.webmanifest"));
  } catch { /* An unavailable check is not proof of installation. */ }
}

// Capture the one-use prompt even if authentication is still loading.
if (phone) {
  checkInstallation();
  window.addEventListener("pageshow", checkInstallation);
  document.addEventListener("visibilitychange", () => {
    if (!document.hidden) checkInstallation();
  });
  window.addEventListener("beforeinstallprompt", event => {
    event.preventDefault();
    // A fresh prompt means the browser considers the app installable again.
    revision++;
    updateInstalled(false);
    promptEvent = event;
  });
  window.addEventListener("appinstalled", () => {
    promptEvent = null;
    // Android may still be installing the WebAPK when this event fires.
    checkInstallation();
    setTimeout(checkInstallation, 5000);
    setTimeout(checkInstallation, 20000);
  });
  if (import.meta.env.PROD && "serviceWorker" in navigator) {
    navigator.serviceWorker.register("/sw.js").catch(() => console.warn("Offline page unavailable"));
  }
}

function isInstalled() {
  return installed || standalone.matches || navigator.standalone === true;
}

function subscribe(check) {
  if (!phone) return () => {};
  changes.addEventListener("change", check);
  standalone.addEventListener("change", check);
  return () => {
    changes.removeEventListener("change", check);
    standalone.removeEventListener("change", check);
  };
}

export default function InstallApp({ dismissible = false }) {
  const dialog = useRef(null);
  const installedNow = useSyncExternalStore(subscribe, isInstalled);
  const [hidden, setHidden] = useState(() => {
    if (!phone) return true;
    try {
      return dismissible && !preview && Number(localStorage.getItem(dismissalKey)) > Date.now();
    } catch {
      return false;
    }
  });

  if (!phone || installedNow) return null;

  function dismiss() {
    setHidden(true);
    if (preview) return;
    try {
      localStorage.setItem(dismissalKey, String(Date.now() + 7 * 86400000));
    } catch { /* Still dismiss when browser storage is disabled. */ }
  }

  async function install() {
    if (!promptEvent || preview) return dialog.current.showModal();
    const event = promptEvent;
    promptEvent = null;
    try {
      await event.prompt();
      const choice = await event.userChoice;
      if (choice.outcome === "dismissed") return;
      checkInstallation();
    } catch {
      dialog.current?.showModal();
    }
  }

  return (
    <aside className={hidden ? "kc-install kc-compact" : "kc-install"} aria-label="Install Kharcha Club">
      <button type="button" className="kc-install-action" onClick={install}>
        <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M12 3v12m-5-5 5 5 5-5M4 16v3a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-3"/>
        </svg>
        <span>Install Kharcha Club<small>Open from your home screen</small></span>
        <span aria-hidden="true">›</span>
      </button>
      {dismissible && !hidden && <button className="kc-install-close" type="button" aria-label="Dismiss install banner" onClick={dismiss}>×</button>}
      <dialog ref={dialog} aria-labelledby="install-title">
        <img src="/main%20logo.png" alt="" width="60" height="60" />
        <h2 id="install-title">Install Kharcha Club</h2>
        {!window.isSecureContext && <p>Use the HTTPS website to install on your phone.</p>}
        {ios ? (
          <ol>
            <li>Open this page in <b>Safari</b> and tap <b>Share</b>.</li>
            <li>Choose <b>Add to Home Screen</b>.</li>
            <li>Enable <b>Open as Web App</b> if shown, then tap <b>Add</b>.</li>
          </ol>
        ) : (
          <ol>
            <li>Open this page in <b>Chrome</b> and tap the <b>⋮</b> menu.</li>
            <li>Choose <b>Add to Home screen</b> or <b>Install app</b>.</li>
            <li>Tap <b>Install</b> or <b>Add</b> to confirm.</li>
          </ol>
        )}
        <button type="button" onClick={() => dialog.current.close()}>Got it</button>
      </dialog>
    </aside>
  );
}
