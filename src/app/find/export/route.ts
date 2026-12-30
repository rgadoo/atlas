import type { NextRequest } from "next/server";
import { getFacts, getToday, getVocab } from "@/lib/data";
import { ask, fromQuery, toCsv } from "@/lib/facts/query";

/** The answer to a question as a file for Excel: the same address as the page, under /find/export. */
export async function GET(request: NextRequest) {
  const [{ fields, rows }, v, today] = await Promise.all([getFacts(), getVocab(), getToday()]);
  const { question } = fromQuery(request.nextUrl.searchParams, fields);
  return new Response(toCsv(ask(rows, fields, question).rows, fields, question, v.application), {
    headers: {
      "content-type": "text/csv; charset=utf-8",
      "content-disposition": `attachment; filename="applications-${today.toISOString().slice(0, 10)}.csv"`,
      "cache-control": "no-store",
    },
  });
}
