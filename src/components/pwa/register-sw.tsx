"use client";

import { useEffect } from "react";

/** Registers /sw.js in production builds so Chrome on Android offers "Install app". */
export function RegisterServiceWorker() {
  useEffect(() => {
    if (process.env.NODE_ENV !== "production" || !("serviceWorker" in navigator)) return;
    navigator.serviceWorker.register("/sw.js").catch((err) => {
      console.error("Service worker registration failed", err);
    });
  }, []);
  return null;
}
