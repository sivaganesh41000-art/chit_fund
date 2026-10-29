"use client";

import { useEffect, useRef } from "react";
import { toast } from "sonner";

/** Show a success toast once after a redirect (e.g. "?new=1"), then tidy the URL. */
export function ToastOnMount({ message }: { message: string }) {
  const shown = useRef(false);
  useEffect(() => {
    if (shown.current) return;
    shown.current = true;
    toast.success(message);
    window.history.replaceState(null, "", window.location.pathname);
  }, [message]);
  return null;
}
