export function Phase({ phase }: { phase: "MVP" | "Phase 2" | "Placeholder" }) {
  const cls = phase === "MVP" ? "chip-accent" : phase === "Phase 2" ? "border-code-line bg-code-bg text-code-ink" : "border-dashed text-faint";
  return <span className={`chip text-[11px] ${cls}`}>{phase}</span>;
}
