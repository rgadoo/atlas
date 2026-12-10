/** Placeholder for an app tab's content while it loads; the header and tabs above stay in place. */
export function TabLoading() {
  return (
    <div className="grid animate-pulse grid-cols-1 gap-5 lg:grid-cols-2">
      <div className="flex flex-col gap-5">
        <div className="panel h-40" />
        <div className="panel h-56" />
      </div>
      <div className="flex flex-col gap-5">
        <div className="panel h-48" />
        <div className="panel h-32" />
      </div>
    </div>
  );
}
