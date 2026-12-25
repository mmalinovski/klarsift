import { Spinner } from "@/components/Spinner";

export default function BenchmarkLoading() {
  return (
    <div className="space-y-8" role="status" aria-live="polite">
      <div className="flex items-center gap-3">
        <Spinner size="md" label="Loading live benchmark" />
        <div>
          <p className="text-sm font-medium text-slate-200">Loading live benchmark data...</p>
          <p className="text-xs text-slate-500">Pulling latest EU CRA readiness results</p>
        </div>
      </div>

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {Array.from({ length: 4 }).map((_, i) => (
          <div
            key={i}
            className="h-28 animate-pulse rounded-xl border border-slate-800 bg-[#10131b] p-4"
          />
        ))}
      </div>

      <div className="space-y-2 rounded-xl border border-slate-800 bg-[#10131b] p-4">
        {Array.from({ length: 7 }).map((_, i) => (
          <div key={i} className="h-11 animate-pulse rounded-lg bg-slate-800/50" />
        ))}
      </div>
    </div>
  );
}
