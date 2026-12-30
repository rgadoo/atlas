/**
 * Text searches that ignore case. The database reads % and _ as "anything", so names that hold them
 * (john_smith) are escaped; otherwise john_smith would find john.smith.
 */
const plain = (s: string) => s.replace(/[\\%_]/g, "\\$&");
/** Exactly this text, in any case. */
export const sameText = (s: string) => ({ equals: plain(s), mode: "insensitive" as const });
/** This text anywhere, in any case. */
export const hasText = (s: string) => ({ contains: plain(s), mode: "insensitive" as const });
