import type { NextRequest } from "next/server";
import { getFacts, getToday, getVocab } from "@/lib/data";
import { ask, fromQuery, inOrder, toCsv } from "@/lib/facts/query";

/** The answer to a question as a file for Excel: the same address as the page, under /find/export. */
export async function GET(request: NextRequest) {
  const [{ fields, rows }, v, today] = await Promise.all([getFacts(), getVocab(), getToday()]);
  const { question } = fromQuery(request.nextUrl.searchParams, fields);
  // The Applications page asks for exactly the apps it shows.
  const codes = request.nextUrl.searchParams.get("codes")?.split(",");
  const wanted = codes ? rows.filter((r) => codes.includes(r.code)) : rows;
  return new Response(toCsv(inOrder(ask(wanted, fields, question)), fields, question, v.application), {
    headers: {
      "content-type": "text/csv; charset=utf-8",
      "content-disposition": `attachment; filename="applications-${today.toISOString().slice(0, 10)}.csv"`,
      "cache-control": "no-store",
    },
  });
}
