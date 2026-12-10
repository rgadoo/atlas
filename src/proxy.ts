import { NextResponse, type NextRequest } from "next/server";

/**
 * Atlas has no sign-in and listens only on this machine. A web page in your browser could
 * still point its own domain at 127.0.0.1 (DNS rebinding) and read Atlas through it, so
 * requests are answered only when addressed to this machine by name.
 *
 * To serve Atlas under another name, list it in ATLAS_ALLOWED_HOSTS (comma-separated).
 */
const LOCAL = ["localhost", "127.0.0.1", "[::1]"];

function allowed(host: string) {
  const name = host.toLowerCase().replace(/:\d+$/, "");
  const extra = (process.env.ATLAS_ALLOWED_HOSTS ?? "").split(",").map((h) => h.trim().toLowerCase()).filter(Boolean);
  return LOCAL.includes(name) || name.endsWith(".localhost") || extra.includes(name);
}

export function proxy(request: NextRequest) {
  const host = request.headers.get("host") ?? "";
  if (allowed(host)) return NextResponse.next();
  return new NextResponse(`Atlas answers only on localhost. To use the name “${host.replace(/:\d+$/, "")}”, add it to ATLAS_ALLOWED_HOSTS.`, {
    status: 421,
    headers: { "content-type": "text/plain; charset=utf-8" },
  });
}
