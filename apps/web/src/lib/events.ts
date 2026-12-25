import { EventEmitter } from "node:events";
import type { ScanReport } from "@vexline/shared";

export type VexlineEvent =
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
  __vexlineEventBus?: EventEmitter;
};

function getEventBus(): EventEmitter {
  if (!globalBus.__vexlineEventBus) {
    const emitter = new EventEmitter();
    emitter.setMaxListeners(200);
    globalBus.__vexlineEventBus = emitter;
  }
  return globalBus.__vexlineEventBus;
}

export function stripReportForBroadcast(report: ScanReport): ScanReport {
  return {
    ...report,
    findings: [],
    components: [],
  };
}

export function emitVexlineEvent(event: VexlineEvent): void {
  getEventBus().emit("event", event);
}

export function subscribeVexlineEvents(listener: (event: VexlineEvent) => void): () => void {
  const bus = getEventBus();
  bus.on("event", listener);
  return () => {
    bus.off("event", listener);
  };
}
