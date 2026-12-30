import { NextResponse } from "next/server";
import { getLiveBenchmarkRows } from "@/lib/store";

export const dynamic = "force-dynamic";

export async function GET() {
  const rows = await getLiveBenchmarkRows();
  return NextResponse.json(
    {
      rows,
      updatedAt: new Date().toISOString(),
    },
    {
      headers: {
        "Cache-Control": "public, max-age=5, stale-while-revalidate=15",
      },
    }
  );
}
