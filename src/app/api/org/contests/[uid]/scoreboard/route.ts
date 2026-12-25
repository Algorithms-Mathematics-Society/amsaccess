import { NextResponse } from "next/server";
import { callAmsApi, errorMessage, forwardedQuery, streamedJson } from "@/lib/server/amsApi";
import { contestRefusal } from "@/lib/server/contestAccess";
import { requireSubject } from "@/lib/server/session";
import { rankBySpeedup, type BenchRunRow } from "@/lib/benchStandings.ts";

type Board = { scoring_mode?: string; rows: Parameters<typeof rankBySpeedup>[0] };

/** The live standings. Staff see through a freeze; the board says when.
 *  `?limit=&offset=` asks for some rows; an older API sends the whole board. */
export async function GET(request: Request, ctx: { params: Promise<{ uid: string }> }) {
  const subject = await requireSubject();
  if (!subject) return NextResponse.json({ error: "Sign in required." }, { status: 401 });

  const { uid } = await ctx.params;
  const refusal = await contestRefusal("scoreboard", uid, subject);
  if (refusal) {
    return NextResponse.json({ error: errorMessage(refusal.data) }, { status: refusal.status });
  }
  const path = `/contests/${encodeURIComponent(uid)}/scoreboard`;
  const page = forwardedQuery(request, ["limit", "offset"]);
  let res = await callAmsApi("GET", `${path}${page}`, null, subject);
  // Speedups reorder a benchmarking round, so its first rows are not known
  // until all of them are ranked. It is sent whole, without page fields.
  if (page && res.ok && (res.data as Board).scoring_mode === "bench")
    res = await callAmsApi("GET", path, null, subject);
  if (!res.ok) return NextResponse.json({ error: errorMessage(res.data) }, { status: res.status });

  const board = res.data as Board;
  if (board.scoring_mode !== "bench") return streamedJson(board);

  // A benchmarking round ranks on measured speedup. A failed read is an error
  // rather than a fallback: the points order would look right and be wrong.
  const bench = await callAmsApi(
    "GET",
    `/contests/${encodeURIComponent(uid)}/bench-round/benchmarks`,
    null,
    subject,
  );
  if (!bench.ok && bench.status !== 404)
    return NextResponse.json({ error: errorMessage(bench.data) }, { status: bench.status });
  const runs = bench.ok ? (bench.data as BenchRunRow[]) : [];
  return NextResponse.json({ ...board, rows: rankBySpeedup(board.rows, runs) });
}
