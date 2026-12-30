"use client";

/** Anything that fails unexpectedly on a page. The menu stays, so nobody is stuck. */
export default function ErrorPage({ reset }: { error: Error; reset: () => void }) {
  return (
    <div role="alert" className="flex min-h-[60vh] flex-col items-center justify-center text-center">
      <h1 className="text-[30px] font-semibold tracking-tight">That didn’t work</h1>
      <p className="mt-2 max-w-[460px] text-[14.5px] text-mute">Something went wrong in Atlas. If you were saving, check the page before saving again. If it keeps happening, tell whoever runs Atlas what you were doing.</p>
      <div className="mt-5 flex gap-2">
        <button type="button" onClick={reset} className="btn btn-pri">Try again</button>
        {/* A full reload, in case the page itself is what broke. */}
        {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
        <a href="/" className="btn">Back to the start</a>
      </div>
    </div>
  );
}
