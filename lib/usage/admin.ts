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
    globalCap: number;
    perUser: PerUserToday[];
    recentEvents: RecentEvent[];
    rejectionsByUser: { userId: string; email: string | null; count: number }[];
  };
  last30: {
    daily: DailyPoint[];
    topSpenders: TopSpender[];
    funnel: { signups: number; firstRender: number; approvedRender: number; paying: number };
  };
}

const num = (v: unknown): number => (Number.isFinite(Number(v)) ? Number(v) : 0);
const dayKey = (iso: string): string => iso.slice(0, 10);
function aiCostOf(e: EventRow): number {
  return e.type === "ai_call" ? num(e.payload?.estimated_cost_usd) : 0;
}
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
  globalCap: number;
}): AdminUsage {
  const { now, todayStartIso, profiles, projects, renders, events, globalCap } = input;
  const projectUser = new Map(projects.map((p) => [p.id, p.user_id]));
  const profById = new Map(profiles.map((p) => [p.id, p]));
  const emailOf = (id: string | null) => (id ? profById.get(id)?.email ?? null : null);

  // ── Today (live) ──────────────────────────────────────────────────────────
  const todayRenders = renders.filter((r) => r.created_at >= todayStartIso);
  const todayEvents = events.filter((e) => e.created_at >= todayStartIso);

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

  // Totals count EVERY row (matches the global cap sum); per-user attribution skips orphan
  // rows whose owner can't be resolved, so the two can legitimately differ.
  let falCost = 0;
  let aiCost = 0;
  for (const r of todayRenders) {
    falCost += num(r.cost_usd);
    const uid = projectUser.get(r.project_id);
    if (!uid) continue;
    const row = ensure(uid);
    row.renders += 1;
    row.spend += num(r.cost_usd);
    row.lastActionAt = maxIso(row.lastActionAt, r.created_at);
  }
  for (const e of todayEvents) {
    aiCost += aiCostOf(e);
    if (!e.user_id) continue;
    const row = ensure(e.user_id);
    row.spend += aiCostOf(e);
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
    d.falCost += num(r.cost_usd);
    const uid = projectUser.get(r.project_id);
    if (uid) d._users.add(uid);
  }
  for (const e of events) {
    const d = ensureDay(dayKey(e.created_at));
    d.aiCost += aiCostOf(e);
    if (e.type === "spend_rejected") d.rejections += 1;
    if (e.user_id && (e.type === "ai_call" || e.type === "generate_done" || e.type === "headless_render")) {
      d._users.add(e.user_id);
    }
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

  // Top spenders all-time is approximated by the 30-day window we fetched (documented).
  const spendMap = new Map<string, { spend: number; renders: number }>();
  for (const r of renders) {
    const uid = projectUser.get(r.project_id);
    if (!uid) continue;
    const s = spendMap.get(uid) ?? { spend: 0, renders: 0 };
    s.spend += num(r.cost_usd);
    s.renders += 1;
    spendMap.set(uid, s);
  }
  for (const e of events) {
    if (!e.user_id) continue;
    const c = aiCostOf(e);
    if (c === 0) continue;
    const s = spendMap.get(e.user_id) ?? { spend: 0, renders: 0 };
    s.spend += c;
    spendMap.set(e.user_id, s);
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
  const funnel = {
    signups: profiles.length,
    firstRender: renderUsers.size,
    approvedRender: approvedUsers.size,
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
      return `${p.provider ?? "fal"} ${p.status ?? ""} · ${String(p.failure_reason ?? "").slice(0, 80)}`;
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
