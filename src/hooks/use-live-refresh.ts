"use client";

import * as React from "react";
import { useRouter } from "next/navigation";

export interface UseLiveRefreshOptions {
  /** Callback to refetch client-side data (e.g., dashboard API or ledger API). */
  onRefresh?: () => void;
  /** Polling interval in ms while the tab/PWA is visible (default: 20s). Set 0 to disable. */
  intervalMs?: number;
  /** Whether to also call Next.js router.refresh() for Server Component data. */
  refreshRouter?: boolean;
}

/**
 * Keeps desktop browsers and installed mobile PWAs fresh without manual reloads:
 * - Revalidates immediately when the tab/app becomes visible again, gains focus, or reconnects online.
 * - Gently polls every `intervalMs` ONLY while visible (zero wasted load in background tabs).
 */
export function useLiveRefresh({
  onRefresh,
  intervalMs = 20_000,
  refreshRouter = true,
}: UseLiveRefreshOptions = {}) {
  const router = useRouter();
  const onRefreshRef = React.useRef(onRefresh);
  onRefreshRef.current = onRefresh;

  const trigger = React.useCallback(() => {
    if (typeof document !== "undefined" && document.visibilityState !== "visible") {
      return;
    }
    if (refreshRouter) {
      router.refresh();
    }
    onRefreshRef.current?.();
  }, [router, refreshRouter]);

  React.useEffect(() => {
    const onVisibility = () => {
      if (document.visibilityState === "visible") trigger();
    };
    const onFocus = () => trigger();
    const onOnline = () => trigger();

    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("focus", onFocus);
    window.addEventListener("online", onOnline);

    let timer: ReturnType<typeof setInterval> | undefined;
    if (intervalMs > 0) {
      timer = setInterval(() => {
        if (document.visibilityState === "visible") {
          trigger();
        }
      }, intervalMs);
    }

    return () => {
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("focus", onFocus);
      window.removeEventListener("online", onOnline);
      if (timer) clearInterval(timer);
    };
  }, [trigger, intervalMs]);
}
