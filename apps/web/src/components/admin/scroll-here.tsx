"use client";

import { useEffect, useRef } from "react";

/**
 * Scrolls its spot into view once, after the page streams in: a `#id` link
 * jumps before a streamed card exists (COM-191).
 */
export function ScrollHere() {
  const ref = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    ref.current?.parentElement?.scrollIntoView({ block: "start" });
  }, []);
  return <span ref={ref} hidden />;
}
