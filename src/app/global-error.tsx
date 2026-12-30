"use client";

/** Shown when even the frame around the pages can't be drawn, most often because the database isn't running. */
export default function GlobalError({ reset }: { error: Error; reset: () => void }) {
  return (
    <html lang="en">
      <body style={{ fontFamily: "system-ui, sans-serif", display: "grid", placeItems: "center", minHeight: "100vh", margin: 0, color: "#1b1d22", background: "#fff" }}>
        <title>Atlas can’t open</title>
        <main role="alert" style={{ maxWidth: 440, padding: 24, textAlign: "center" }}>
          <h1 style={{ fontSize: 26 }}>Atlas can’t open right now</h1>
          <p style={{ lineHeight: 1.6 }}>Its database may still be starting. Wait a moment and try again. If that doesn’t help, whoever runs Atlas can check that the database container is running.</p>
          <button type="button" onClick={reset} style={{ font: "inherit", padding: "8px 16px", cursor: "pointer" }}>
            Try again
          </button>
        </main>
      </body>
    </html>
  );
}
