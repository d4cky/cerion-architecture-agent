// Pure aggregation for the operator usage dashboard (/admin/usage). The route fetches raw rows
// with the service client; everything here is deterministic + unit-testable with no I/O.
import { asTier, effectiveUserCap } from "@/lib/usage/limits";

export interface ProfileRow {
  id: string;
  email: string | null;
  tier?: unknown;
  daily_spend_cap_usd?: number | null;
  created_at?: string;
}
export interface RenderRow {
  project_id: string;
  cost_usd?: number | null;
  created_at: string;
  status?: string | null;
}
export interface EventRow {
  user_id: string | null;
  type: string;
  payload?: Record<string, unknown> | null;
  created_at: string;
}
/** Authoritative spend rows (spend_ledger). The money figures are derived from these, so the
 *  dashboard matches what the cap actually enforces even if render_versions/events were tampered. */
export interface LedgerRow {
  user_id: string | null;
  kind: string; // 'fal' | 'ai'
  cost_usd?: number | null;
  created_at: string;
}

export interface PerUserToday {
  userId: string;
  email: string | null;
  tier: string;
  renders: number;
  spend: number;
  cap: number;
  pctOfCap: number | null; // null when uncapped (admin)
  lastActionAt: string | null;
}
export interface DailyPoint {
  date: string; // YYYY-MM-DD (UTC)
  renders: number;
  falCost: number;
  aiCost: number;
  total: number;
  uniqueUsers: number;
  rejections: number;
}
export interface TopSpender {
  userId: string;
  email: string | null;
  spend: number;
  renders: number;
}
export interface RecentEvent {
  type: string;
  userId: string | null;
  email: string | null;
  at: string;
  summary: string;
}
export interface AdminUsage {
  generatedAt: string;
  today: {
    falCost: number;
    aiCost: number;
    total: number;
    /** null = no global backstop configured. */
    globalCap: number | null;
    perUser: PerUserToday[];
    recentEvents: RecentEvent[];
    rejectionsByUser: { userId: string; email: string | null; count: number }[];
  };
  last30: {
    daily: DailyPoint[];
    topSpenders: TopSpender[];
    /**
     * Where people stop. `enhancedRender` is the strongest step: since PR #37 a completed 4K
     * enhance endorses the source draft, so it separates "liked it" from "paid to keep it" —
     * and it is what feeds the training flywheel.
     */
    funnel: {
      signups: number;
      firstRender: number;
      approvedRender: number;
      enhancedRender: number;
      paying: number;
    };
  };
}

const num = (v: unknown): number => (Number.isFinite(Number(v)) ? Number(v) : 0);
const dayKey = (iso: string): string => iso.slice(0, 10);
function maxIso(a: string | null, b: string): string {
  return !a || b > a ? b : a;
}

export function buildAdminUsage(input: {
  now: Date;
  todayStartIso: string;
  profiles: ProfileRow[];
  projects: { id: string; user_id: string }[];
  renders: RenderRow[]; // last 30 days
  events: EventRow[]; // last 30 days
  ledger: LedgerRow[]; // last 30 days — authoritative spend
  globalCap: number | null;
}): AdminUsage {
  const { now, todayStartIso, profiles, projects, renders, events, ledger, globalCap } = input;
  const projectUser = new Map(projects.map((p) => [p.id, p.user_id]));
  const profById = new Map(profiles.map((p) => [p.id, p]));
  const emailOf = (id: string | null) => (id ? profById.get(id)?.email ?? null : null);

  // ── Today (live) ──────────────────────────────────────────────────────────
  const todayRenders = renders.filter((r) => r.created_at >= todayStartIso);
  const todayEvents = events.filter((e) => e.created_at >= todayStartIso);
  const todayLedger = ledger.filter((l) => l.created_at >= todayStartIso);

  const perUserMap = new Map<string, PerUserToday>();
  const ensure = (userId: string): PerUserToday => {
    let row = perUserMap.get(userId);
    if (!row) {
      const prof = profById.get(userId);
      const tier = asTier(prof?.tier);
      const cap = effectiveUserCap(tier, prof?.daily_spend_cap_usd ?? null);
      row = { userId, email: prof?.email ?? null, tier, renders: 0, spend: 0, cap, pctOfCap: null, lastActionAt: null };
      perUserMap.set(userId, row);
    }
    return row;
  };

  // Money comes from the authoritative ledger (matches the enforced cap); render/event rows
  // supply activity COUNTS and last-seen only. The two can legitimately differ — e.g. a user who
  // deleted their render_versions rows still shows ledger spend, which is exactly what we want.
  let falCost = 0;
  let aiCost = 0;
  for (const l of todayLedger) {
    if (l.kind === "ai") aiCost += num(l.cost_usd);
    else falCost += num(l.cost_usd);
    if (!l.user_id) continue;
    const row = ensure(l.user_id);
    row.spend += num(l.cost_usd);
    row.lastActionAt = maxIso(row.lastActionAt, l.created_at);
  }
  for (const r of todayRenders) {
    const uid = projectUser.get(r.project_id);
    if (!uid) continue;
    const row = ensure(uid);
    row.renders += 1;
    row.lastActionAt = maxIso(row.lastActionAt, r.created_at);
  }
  for (const e of todayEvents) {
    if (!e.user_id) continue;
    const row = ensure(e.user_id);
    row.lastActionAt = maxIso(row.lastActionAt, e.created_at);
  }
  const perUser = [...perUserMap.values()]
    .map((r) => ({ ...r, pctOfCap: Number.isFinite(r.cap) && r.cap > 0 ? r.spend / r.cap : null }))
    .sort((a, b) => b.spend - a.spend);

  const rejMap = new Map<string, number>();
  for (const e of todayEvents) {
    if (e.type === "spend_rejected" && e.user_id) rejMap.set(e.user_id, (rejMap.get(e.user_id) ?? 0) + 1);
  }
  const rejectionsByUser = [...rejMap.entries()]
    .map(([userId, count]) => ({ userId, email: emailOf(userId), count }))
    .sort((a, b) => b.count - a.count);

  const recentEvents: RecentEvent[] = [...todayEvents]
    .sort((a, b) => (a.created_at < b.created_at ? 1 : -1))
    .slice(0, 50)
    .map((e) => ({ type: e.type, userId: e.user_id, email: emailOf(e.user_id), at: e.created_at, summary: summarize(e) }));

  // ── Last 30 days ──────────────────────────────────────────────────────────
  const dayMap = new Map<string, DailyPoint & { _users: Set<string> }>();
  const ensureDay = (date: string) => {
    let d = dayMap.get(date);
    if (!d) {
      d = { date, renders: 0, falCost: 0, aiCost: 0, total: 0, uniqueUsers: 0, rejections: 0, _users: new Set() };
      dayMap.set(date, d);
    }
    return d;
  };
  for (const r of renders) {
    const d = ensureDay(dayKey(r.created_at));
    d.renders += 1;
    const uid = projectUser.get(r.project_id);
    if (uid) d._users.add(uid);
  }
  for (const e of events) {
    const d = ensureDay(dayKey(e.created_at));
    if (e.type === "spend_rejected") d.rejections += 1;
    if (e.user_id && (e.type === "ai_call" || e.type === "generate_done" || e.type === "headless_render")) {
      d._users.add(e.user_id);
    }
  }
  // Daily cost splits come from the ledger (authoritative), not render/event rows.
  for (const l of ledger) {
    const d = ensureDay(dayKey(l.created_at));
    if (l.kind === "ai") d.aiCost += num(l.cost_usd);
    else d.falCost += num(l.cost_usd);
  }
  const daily: DailyPoint[] = [...dayMap.values()]
    .map((d) => ({
      date: d.date,
      renders: d.renders,
      falCost: d.falCost,
      aiCost: d.aiCost,
      total: d.falCost + d.aiCost,
      uniqueUsers: d._users.size,
      rejections: d.rejections,
    }))
    .sort((a, b) => (a.date < b.date ? 1 : -1));

  // Top spenders all-time is approximated by the 30-day window we fetched (documented). Spend is
  // ledger-derived (authoritative); render counts come from render_versions for context.
  const spendMap = new Map<string, { spend: number; renders: number }>();
  for (const r of renders) {
    const uid = projectUser.get(r.project_id);
    if (!uid) continue;
    const s = spendMap.get(uid) ?? { spend: 0, renders: 0 };
    s.renders += 1;
    spendMap.set(uid, s);
  }
  for (const l of ledger) {
    if (!l.user_id) continue;
    const c = num(l.cost_usd);
    if (c === 0) continue;
    const s = spendMap.get(l.user_id) ?? { spend: 0, renders: 0 };
    s.spend += c;
    spendMap.set(l.user_id, s);
  }
  const topSpenders: TopSpender[] = [...spendMap.entries()]
    .map(([userId, s]) => ({ userId, email: emailOf(userId), spend: s.spend, renders: s.renders }))
    .sort((a, b) => b.spend - a.spend)
    .slice(0, 10);

  // Funnel
  const renderUsers = new Set<string>();
  const approvedUsers = new Set<string>();
  for (const r of renders) {
    const uid = projectUser.get(r.project_id);
    if (!uid) continue;
    renderUsers.add(uid);
    if (r.status === "approved") approvedUsers.add(uid);
  }
  // Unique users, not events: one architect enhancing ten drafts is one user reaching the step.
  const enhancedUsers = new Set(
    events
      .filter((e) => e.type === "generate_done" && e.payload?.action === "enhance" && e.user_id)
      .map((e) => e.user_id as string),
  );
  const funnel = {
    signups: profiles.length,
    firstRender: renderUsers.size,
    approvedRender: approvedUsers.size,
    enhancedRender: enhancedUsers.size,
    paying: profiles.filter((p) => asTier(p.tier) === "paid").length,
  };

  return {
    generatedAt: now.toISOString(),
    today: { falCost, aiCost, total: falCost + aiCost, globalCap, perUser, recentEvents, rejectionsByUser },
    last30: { daily, topSpenders, funnel },
  };
}

function summarize(e: EventRow): string {
  const p = e.payload ?? {};
  switch (e.type) {
    case "generate_done":
      return `${p.model ?? "?"} · $${num(p.cost).toFixed(4)} · qc ${p.score ?? "?"}`;
    case "generate_failed":
      return `${p.model ?? p.provider ?? "engine"} ${p.status ?? ""} · ${String(p.failure_reason ?? "").slice(0, 80)}`;
    case "ai_call":
      return `${p.model ?? "?"} · ${num(p.input_tokens)}→${num(p.output_tokens)} tok · $${num(p.estimated_cost_usd).toFixed(5)}`;
    case "spend_rejected":
      return `${p.reason ?? "rejected"} · $${num(p.spent).toFixed(3)}/$${num(p.cap).toFixed(2)}`;
    case "suspicious_input":
      return `${p.route ?? "?"} · ${(Array.isArray(p.patterns) ? p.patterns.length : 0)} pattern(s)`;
    case "headless_render":
      return `${p.model ?? "?"} (CAD)`;
    default:
      return e.type;
  }
}
