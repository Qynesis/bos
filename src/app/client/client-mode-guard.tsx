"use client";
import { useEffect } from "react";

/**
 * Keeps the customer inside client mode.
 * - If client mode was reached by in-app navigation, reload it as a full page so the browser holds no cached
 *   workspace pages that Back could show.
 * - Back stays on this screen (the server would ask for the staff password anyway; this avoids even a flash of the
 *   lock screen in front of the client).
 */
export function ClientModeGuard() {
  useEffect(() => {
    const nav = performance.getEntriesByType("navigation")[0] as PerformanceNavigationTiming | undefined;
    if (nav && !new URL(nav.name).pathname.startsWith("/client")) {
      location.replace(location.href);
      return;
    }
    history.pushState({ clientMode: true }, "", location.href);
    const onPop = () => history.pushState({ clientMode: true }, "", location.href);
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, []);
  return null;
}
