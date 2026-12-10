import Link from "next/link";

export default function NotFound() {
  return (
    <div className="flex min-h-[60vh] flex-col items-center justify-center text-center">
      <div className="lbl mb-3">Not found</div>
      <h1 className="text-[30px] font-semibold tracking-tight">Nothing here</h1>
      <p className="mt-2 max-w-[420px] text-[14.5px] text-mute">That app code or page doesn&rsquo;t exist. It may have been renamed or archived.</p>
      <div className="mt-5 flex gap-2">
        <Link href="/applications" className="btn btn-pri">All applications</Link>
        <Link href="/" className="btn">Back to Pulse</Link>
      </div>
    </div>
  );
}
