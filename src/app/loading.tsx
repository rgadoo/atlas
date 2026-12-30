export default function Loading() {
  return (
    <div className="animate-pulse">
      <div className="mb-3 h-3 w-24 rounded bg-raise" />
      <div className="mb-8 h-9 w-72 rounded bg-raise" />
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        {Array.from({ length: 8 }, (_, i) => (
          <div key={i} className="panel h-32" />
        ))}
      </div>
    </div>
  );
}
