/** What else is affected when an app stops: whoever receives data from it, then whoever receives data from them. */
export interface Flow {
  from: string;
  to: string;
  /** How the data travels, in words. */
  how: string;
}
export interface Affected {
  key: string;
  /** 1 = gets data straight from it. */
  steps: number;
  /** The one it gets the data from. */
  via: string;
  how: string;
}

export function impact(flows: readonly Flow[], start: string): Affected[] {
  const out = new Map<string, Affected>();
  let edge = [start];
  for (let steps = 1; edge.length; steps++) {
    const next: string[] = [];
    for (const via of edge)
      for (const f of flows) {
        if (f.from !== via || f.to === start || out.has(f.to)) continue;
        out.set(f.to, { key: f.to, steps, via, how: f.how });
        next.push(f.to);
      }
    edge = next;
  }
  return [...out.values()];
}

/** Whoever sends straight to it, and can't while it is down. The first way it sends counts: callers list live ones first. */
export const cutOff = (flows: readonly Flow[], start: string): Affected[] =>
  flows
    .filter((f, i) => f.to === start && f.from !== start && flows.findIndex((g) => g.to === start && g.from === f.from) === i)
    .map((f) => ({ key: f.from, steps: 1, via: start, how: f.how }));

/** Data that moves as things happen stops at once; a nightly file can wait until morning. */
export const isLive = (x: { how: string }) => /real.?time|live|instant|continuous|on demand/i.test(x.how);
