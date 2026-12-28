import { useEffect, useState } from "react";

export function Updates({ busy }: { busy: boolean }) {
  const [ready, setReady] = useState(false);
  useEffect(() => {
    if (!import.meta.env.PROD || !("serviceWorker" in navigator)) return;
    const workers = navigator.serviceWorker;
    let controlled = Boolean(workers.controller);
    function changed() {
      if (controlled) setReady(true);
      controlled = true;
    }
    workers.addEventListener("controllerchange", changed);
    const registration = workers
      .register("/sw.js", { updateViaCache: "none" })
      .catch(() => null);
    function check() {
      if (navigator.onLine && document.visibilityState === "visible")
        void registration.then((reg) => reg?.update()).catch(() => {});
    }
    window.addEventListener("online", check);
    document.addEventListener("visibilitychange", check);
    window.addEventListener("pageshow", check);
    const timer = window.setInterval(check, 15 * 60 * 1000);
    return () => {
      workers.removeEventListener("controllerchange", changed);
      window.removeEventListener("online", check);
      document.removeEventListener("visibilitychange", check);
      window.removeEventListener("pageshow", check);
      clearInterval(timer);
    };
  }, []);
  useEffect(() => {
    if (ready && !busy && !document.querySelector("form,input,textarea"))
      location.reload();
  }, [ready, busy]);
  if (!ready) return null;
  return (
    <aside role="status">
      A new version is ready. Save any changes first.{" "}
      <button type="button" disabled={busy} onClick={() => location.reload()}>
        Update now
      </button>
    </aside>
  );
}
