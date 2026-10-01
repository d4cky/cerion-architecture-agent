"use client";

import { useState } from "react";
import { LAUNCH_PLAN_CHOICES, PAYER_CHOICES, launchPrice, type Payer, type PlanInterest } from "@/lib/landing/launch";

type Status = "idle" | "saving" | "saved" | "error";

const chip = (on: boolean) =>
  `rounded-md border px-3 py-2.5 text-left transition-colors ${
    on ? "border-cerion-accent bg-cerion-accent/10 text-cerion-paper" : "border-white/10 bg-white/[0.03] text-white/70 hover:border-white/25"
  }`;

/**
 * The waitlist's one question: which plan would you pick at launch, and who would pay. Each click
 * saves (PUT /api/waitlist/interest) — there's no submit button to forget. The answers are the
 * willingness-to-pay data docs/PRICING.md asks for, shown per user in the Hub.
 */
export function LaunchPlanQuestion({ initialPlan, initialPayer }: { initialPlan: PlanInterest | null; initialPayer: Payer | null }) {
  const [plan, setPlan] = useState<PlanInterest | null>(initialPlan);
  const [payer, setPayer] = useState<Payer | null>(initialPayer);
  const [status, setStatus] = useState<Status>(initialPlan ? "saved" : "idle");

  async function save(nextPlan: PlanInterest, nextPayer: Payer | null) {
    setStatus("saving");
    try {
      const res = await fetch("/api/waitlist/interest", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ plan: nextPlan, payer: nextPayer }),
      });
      setStatus(res.ok ? "saved" : "error");
    } catch {
      setStatus("error");
    }
  }

  const pickPlan = (id: PlanInterest) => {
    const nextPayer = id === "unsure" ? null : payer;
    setPlan(id);
    setPayer(nextPayer);
    void save(id, nextPayer);
  };
  const pickPayer = (id: Payer) => {
    if (!plan) return;
    setPayer(id);
    void save(plan, id);
  };

  return (
    <section className="mt-8" aria-labelledby="launch-plan-q">
      <h2 id="launch-plan-q" className="text-sm font-semibold text-cerion-paper">
        While you wait: which plan would you pick at launch?
      </h2>
      <p className="mt-1 text-xs text-white/45">Planned prices. Your answer helps us set them, and changes nothing about your place in line.</p>
      <div role="radiogroup" aria-labelledby="launch-plan-q" className="mt-3 grid gap-2 sm:grid-cols-2">
        {LAUNCH_PLAN_CHOICES.map((c) => {
          const price = launchPrice(c);
          return (
            <button key={c.id} type="button" role="radio" aria-checked={plan === c.id} onClick={() => pickPlan(c.id)} className={chip(plan === c.id)}>
              <span className="block text-sm font-medium">{c.label}</span>
              {price && <span className="mt-0.5 block text-xs tabular-nums text-white/60">{price}</span>}
              <span className="mt-0.5 block text-xs text-white/40">{c.note}</span>
            </button>
          );
        })}
      </div>

      {plan && plan !== "unsure" && (
        <div className="mt-4">
          <p id="launch-payer-q" className="text-sm text-white/70">Who would pay for it?</p>
          <div role="radiogroup" aria-labelledby="launch-payer-q" className="mt-2 flex flex-wrap gap-2">
            {PAYER_CHOICES.map((c) => (
              <button key={c.id} type="button" role="radio" aria-checked={payer === c.id} onClick={() => pickPayer(c.id)} className={chip(payer === c.id)}>
                <span className="text-sm">{c.label}</span>
              </button>
            ))}
          </div>
        </div>
      )}

      <p className="mt-3 min-h-[1.25rem] text-xs" aria-live="polite">
        {status === "saving" && <span className="text-white/45">Saving…</span>}
        {status === "saved" && <span className="text-emerald-300/90">Saved. Thank you.</span>}
        {status === "error" && <span className="text-amber-300/90">That didn&apos;t save. Try again in a moment.</span>}
      </p>
    </section>
  );
}
