import type { NextConfig } from "next";

// What a page may load and who may show it in a frame. Everything Atlas needs comes from Atlas itself, so even
// if a harmful text slipped through, it couldn't fetch code from, or send data to, another site.
const CSP = [
  "default-src 'self'",
  // Next's own start-up scripts and the theme script are inline. Development also needs eval.
  `script-src 'self' 'unsafe-inline'${process.env.NODE_ENV === "development" ? " 'unsafe-eval'" : ""}`,
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' blob: data:",
  "font-src 'self'",
  "connect-src 'self'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
].join("; ");

const nextConfig: NextConfig = {
  /* config options here */
  // Next's own button would cover the bottom of the menu while developing.
  devIndicators: false,
  // Addresses from earlier versions. Everything is now changed on the page that shows it.
  redirects: async () => [
    { source: "/sources", destination: "/data", permanent: false },
    { source: "/admin/applications", destination: "/applications", permanent: false },
    { source: "/admin/applications/new", destination: "/applications/new", permanent: false },
    { source: "/applications/:code/integrations", destination: "/applications/:code/technology#connections", permanent: false },
    { source: "/applications/:code/notes", destination: "/applications/:code/pulse#history", permanent: false },
    { source: "/applications/:code/history", destination: "/applications/:code/pulse#history", permanent: false },
    ...["people", "technology", "integrations"].flatMap((s) => [
      { source: `/admin/${s}`, destination: `/${s}`, permanent: false },
      { source: `/admin/${s}/new`, destination: `/${s}/new`, permanent: false },
      { source: `/admin/${s}/:id`, destination: s === "integrations" ? `/${s}/:id` : `/${s}/:id?edit=1`, permanent: false },
    ]),
  ],
  poweredByHeader: false,
  headers: async () => [
    {
      source: "/:path*",
      headers: [
        { key: "Content-Security-Policy", value: CSP },
        { key: "X-Content-Type-Options", value: "nosniff" },
        { key: "X-Frame-Options", value: "DENY" },
        // Links to other sites don't tell them which app or question was open here.
        { key: "Referrer-Policy", value: "same-origin" },
        { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
      ],
    },
  ],
  cacheComponents: true,
  partialPrefetching: true,
  experimental: {
    // Spreadsheet uploads: the Import page accepts files up to 5 MB, plus form overhead.
    serverActions: { bodySizeLimit: "6mb" },
  },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
