import { Spinner } from "@/components/Spinner";

export default function Loading() {
  return (
    <div
      role="status"
      aria-live="polite"
      className="flex min-h-[45vh] flex-col items-center justify-center gap-3 text-center"
    >
      <Spinner size="lg" label="Loading page" />
      <p className="text-sm text-slate-400">Loading Klarsift...</p>
    </div>
  );
}
