import { Spinner } from "@/components/Spinner";

export default function ReportLoading() {
  return (
    <div className="space-y-6" role="status" aria-live="polite">
      <div className="flex items-center gap-3 border-b border-slate-800 pb-6">
        <Spinner size="md" label="Loading CRA report" />
        <div>
          <p className="text-sm font-medium text-slate-200">Opening CRA readiness report...</p>
          <p className="text-xs text-slate-500">
            Loading reachability results, SBOM components, and OpenVEX draft
          </p>
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {Array.from({ length: 4 }).map((_, i) => (
          <div
            key={i}
            className="h-32 animate-pulse rounded-xl border border-slate-800 bg-[#10131b] p-4"
          />
        ))}
      </div>

      <div className="space-y-3">
        {Array.from({ length: 4 }).map((_, i) => (
          <div
            key={i}
            className="h-24 animate-pulse rounded-xl border border-slate-800 bg-[#10131b]"
          />
        ))}
      </div>
    </div>
  );
}
