"use client";

import { useEffect, useRef, useState } from "react";
import type { KlarsiftEvent } from "./events";

export type LiveConnectionState = "connecting" | "connected" | "reconnecting";

export function useLiveEvents(onEvent: (event: KlarsiftEvent) => void): LiveConnectionState {
  const [state, setState] = useState<LiveConnectionState>("connecting");
  const handlerRef = useRef(onEvent);

  useEffect(() => {
    handlerRef.current = onEvent;
  }, [onEvent]);

  useEffect(() => {
    if (typeof EventSource === "undefined") {
      setState("reconnecting");
      return;
    }

    let es: EventSource | null = null;
    let closed = false;

    const connect = () => {
      if (closed) return;
      es = new EventSource("/api/events");

      const handleIncoming = (raw: MessageEvent<string>) => {
        try {
          const parsed = JSON.parse(raw.data) as KlarsiftEvent;
          if (parsed.type === "connected") {
            setState("connected");
          }
          handlerRef.current(parsed);
        } catch {
          // Ignore malformed event payloads
        }
      };

      es.addEventListener("connected", handleIncoming as EventListener);
      es.addEventListener("scan:started", handleIncoming as EventListener);
      es.addEventListener("scan:completed", handleIncoming as EventListener);
      es.addEventListener("scan:failed", handleIncoming as EventListener);

      es.onopen = () => {
        if (!closed) setState("connected");
      };

      es.onerror = () => {
        if (!closed) setState("reconnecting");
      };
    };

    connect();

    const onOnline = () => {
      if (!closed && (!es || es.readyState === EventSource.CLOSED)) {
        setState("reconnecting");
        connect();
      }
    };

    window.addEventListener("online", onOnline);

    return () => {
      closed = true;
      window.removeEventListener("online", onOnline);
      es?.close();
    };
  }, []);

  return state;
}
