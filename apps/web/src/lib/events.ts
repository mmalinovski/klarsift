import { EventEmitter } from "node:events";
import type { ScanReport } from "@klarsift/shared";

export type KlarsiftEvent =
  | {
      type: "connected";
      timestamp: string;
    }
  | {
      type: "scan:started";
      owner: string;
      repo: string;
      timestamp: string;
    }
  | {
      type: "scan:completed";
      owner: string;
      repo: string;
      report: ScanReport;
      timestamp: string;
    }
  | {
      type: "scan:failed";
      owner: string;
      repo: string;
      error: string;
      timestamp: string;
    };

const globalBus = globalThis as unknown as {
  __klarsiftEventBus?: EventEmitter;
};

function getEventBus(): EventEmitter {
  if (!globalBus.__klarsiftEventBus) {
    const emitter = new EventEmitter();
    emitter.setMaxListeners(200);
    globalBus.__klarsiftEventBus = emitter;
  }
  return globalBus.__klarsiftEventBus;
}

export function stripReportForBroadcast(report: ScanReport): ScanReport {
  return {
    ...report,
    findings: [],
    components: [],
  };
}

export function emitKlarsiftEvent(event: KlarsiftEvent): void {
  getEventBus().emit("event", event);
}

export function subscribeKlarsiftEvents(listener: (event: KlarsiftEvent) => void): () => void {
  const bus = getEventBus();
  bus.on("event", listener);
  return () => {
    bus.off("event", listener);
  };
}
