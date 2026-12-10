export function Phase({ phase }: { phase: "MVP" | "Phase 2" | "Placeholder" }) {
  const cls = phase === "MVP" ? "chip-accent" : phase === "Phase 2" ? "border-[#2c3a6b] bg-[#151b33] text-[#9aa6ff]" : "border-dashed text-faint";
  return <span className={`chip text-[11px] ${cls}`}>{phase}</span>;
}
