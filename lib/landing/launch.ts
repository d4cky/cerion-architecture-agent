// Waitlist-first launch: what the public pages say depends on two Hub switches (Site Status):
//   sign-ups open + auto-approve on  → "open"     — accounts go straight into the studio;
//   sign-ups open + auto-approve off → "waitlist" — accounts are created and wait for approval;
//   sign-ups closed                  → "closed"   — nobody new can join.
// The founding offer and the launch plan choices are planned prices (docs/PRICING.md §4); billing
// doesn't exist yet, so these are what we tell people and ask them, not what we charge.

export type AccessMode = "open" | "waitlist" | "closed";

export function accessMode(site: { signupsOpen: boolean; autoApprove: boolean }): AccessMode {
  if (!site.signupsOpen) return "closed";
  return site.autoApprove ? "open" : "waitlist";
}

/** The main call to action (hero, closing section, pricing). */
export function primaryCta(mode: AccessMode): string {
  if (mode === "open") return "Get started";
  if (mode === "waitlist") return "Join the waitlist";
  return "Get access";
}

/** The short label for the nav button, which has little room on phones. */
export function navCta(mode: AccessMode): string {
  if (mode === "open") return "Sign up";
  if (mode === "waitlist") return "Join waitlist";
  return "Get access";
}

/** Who gets the founding price, and what it is. One place, so every page says the same thing. */
export const FOUNDING_OFFER = { members: 100, percentOff: 20, months: 12 } as const;

export function foundingOfferLine(): string {
  const { members, percentOff, months } = FOUNDING_OFFER;
  return `The first ${members} members we let in get Studio at ${percentOff}% off for their first ${months} months.`;
}

/** The answers the waitlist asks for. Ids match the CHECK constraints in migration 0037. */
export const PLAN_INTEREST_IDS = ["student", "solo", "studio", "team", "unsure"] as const;
export type PlanInterest = (typeof PLAN_INTEREST_IDS)[number];

export const PAYER_IDS = ["me", "firm"] as const;
export type Payer = (typeof PAYER_IDS)[number];

export interface LaunchPlanChoice {
  id: PlanInterest;
  label: string;
  /** Planned monthly price (per seat for Team); null for "not sure". */
  usd: number | null;
  vnd: number | null;
  /** Priced per person rather than per account. */
  perSeat?: boolean;
  note: string;
}

export const LAUNCH_PLAN_CHOICES: readonly LaunchPlanChoice[] = [
  { id: "student", label: "Student", usd: 4, vnd: 99_000, note: "200 credits a month, with a school email" },
  { id: "solo", label: "Solo", usd: 9, vnd: 199_000, note: "300 credits a month" },
  { id: "studio", label: "Studio", usd: 19, vnd: 499_000, note: "800 credits a month, precision tools included" },
  { id: "team", label: "Team", usd: 19, vnd: 499_000, perSeat: true, note: "3+ people, shared credits and projects, one invoice" },
  { id: "unsure", label: "Not sure yet", usd: null, vnd: null, note: "Tell us later" },
];

export const PAYER_CHOICES: readonly { id: Payer; label: string }[] = [
  { id: "me", label: "I would" },
  { id: "firm", label: "My firm would" },
];

/** "199.000₫" — the dong grouped with dots, as Vietnamese prices are written. */
export function formatVnd(n: number): string {
  return `${String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, ".")}₫`;
}

/** "$9 · 199.000₫ a month", or "… a seat a month" for Team. */
export function launchPrice(c: LaunchPlanChoice): string | null {
  if (c.usd === null || c.vnd === null) return null;
  return `$${c.usd} · ${formatVnd(c.vnd)} ${c.perSeat ? "a seat a month" : "a month"}`;
}
