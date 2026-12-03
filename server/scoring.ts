// Lead scoring rules. Adjust the weights here; scores are recomputed from raw activity whenever a lead acts.

export const WEIGHTS = {
  read: 2, // each distinct article read (60% scrolled and 30 s on page)
  readCap: 20,
  download: 10, // each distinct whitepaper downloaded
  returnVisit: 3, // each session after the first
  returnCap: 15,
  solutionPage: 3, // each distinct service or industry detail page viewed
  solutionCap: 15,
  contactIntent: 8, // visited Contact, clicked the email address or copied it (once)
  newsletter: 5,
  businessEmail: 5,
};

export const TIERS = { warm: 10, hot: 25 };
const DECAY_EVERY = 30 * 86_400_000; // lose 1 point per 30 days without activity

export type Activity = {
  reads: number;
  downloads: number;
  sessions: number;
  solutionPages: number;
  contactIntent: number;
  newsletter: boolean;
  businessEmail: boolean;
};

export function scoreOf(a: Activity): number {
  const w = WEIGHTS;
  return (
    Math.min(a.reads * w.read, w.readCap) +
    a.downloads * w.download +
    Math.min(Math.max(0, a.sessions - 1) * w.returnVisit, w.returnCap) +
    Math.min(a.solutionPages * w.solutionPage, w.solutionCap) +
    (a.contactIntent > 0 ? w.contactIntent : 0) +
    (a.newsletter ? w.newsletter : 0) +
    (a.businessEmail ? w.businessEmail : 0)
  );
}

export function decayed(score: number, lastActivity: number | null | undefined, now = Date.now()): number {
  if (!lastActivity) return score;
  return Math.max(0, score - Math.floor(Math.max(0, now - lastActivity) / DECAY_EVERY));
}

export type Tier = 'cold' | 'warm' | 'hot';
export const tierOf = (score: number): Tier => (score >= TIERS.hot ? 'hot' : score >= TIERS.warm ? 'warm' : 'cold');
