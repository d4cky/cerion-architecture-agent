"use client";

import { useEffect, useRef, useState } from "react";
import Turnstile, { TURNSTILE_ENABLED } from "@/components/auth/Turnstile";
import { CONTACT_LIMITS, CONTACT_TOPICS, type ContactTopic } from "@/lib/site/contact";

type Status = { kind: "idle" } | { kind: "sending" } | { kind: "sent"; ref: string } | { kind: "error"; message: string };

const FIELD_LABEL: Record<string, string> = { name: "your name", email: "a valid email", topic: "a topic", message: "a message of at least 10 characters" };

const inputClass =
  "mt-2 block w-full rounded-lg border border-white/10 bg-white/[0.03] px-3.5 py-3 text-base text-cerion-paper placeholder:text-white/30 outline-none transition-colors focus:border-cerion-accent/70 focus:bg-white/[0.05] focus:ring-2 focus:ring-cerion-accent/25 sm:text-sm";

/**
 * The contact form. Posts to /api/contact; a honeypot and a fill-time check filter bots silently,
 * and the Turnstile widget appears when the deployment has one configured.
 */
export function ContactForm({ initialTopic }: { initialTopic: ContactTopic }) {
  // When the form appeared (set after mount): an instant submit reads as a script.
  const startedAt = useRef(0);
  useEffect(() => {
    startedAt.current = Date.now();
  }, []);
  const [topic, setTopic] = useState<ContactTopic>(initialTopic);
  const [message, setMessage] = useState("");
  const [captcha, setCaptcha] = useState<string | null>(null);
  const [captchaReset, setCaptchaReset] = useState(0);
  const [status, setStatus] = useState<Status>({ kind: "idle" });
  const hint = CONTACT_TOPICS.find((t) => t.id === topic)?.hint;

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (status.kind === "sending") return;
    const form = new FormData(e.currentTarget);
    setStatus({ kind: "sending" });
    try {
      const res = await fetch("/api/contact", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: form.get("name"),
          email: form.get("email"),
          company: form.get("company") || undefined,
          topic,
          message,
          website: form.get("website") || undefined,
          startedAt: startedAt.current,
          turnstileToken: captcha ?? undefined,
        }),
      });
      const body = (await res.json().catch(() => ({}))) as { ref?: string; error?: string; fields?: string[] };
      if (res.ok && body.ref) {
        setStatus({ kind: "sent", ref: body.ref });
        return;
      }
      setCaptchaReset((n) => n + 1);
      setCaptcha(null);
      if (body.error === "invalid_request" && body.fields?.length) {
        setStatus({ kind: "error", message: `Please check ${body.fields.map((f) => FIELD_LABEL[f] ?? f).join(", ")}.` });
      } else if (body.error === "rate_limited") {
        setStatus({ kind: "error", message: "That's a lot of messages in a short time — please wait a few minutes and try again." });
      } else if (body.error === "verification_failed") {
        setStatus({ kind: "error", message: "We couldn't verify you're human. Please complete the check and try again." });
      } else {
        setStatus({ kind: "error", message: "Your message didn't go through. Please try again in a moment." });
      }
    } catch {
      setStatus({ kind: "error", message: "You seem to be offline. Your message is still here — try again when you're connected." });
    }
  }

  if (status.kind === "sent") {
    return (
      <div role="status" className="rounded-2xl bg-white/[0.03] p-7 ring-1 ring-white/[0.08] sm:p-9">
        <span aria-hidden className="flex h-11 w-11 items-center justify-center rounded-full bg-cerion-accent/15 text-xl text-cerion-accent">
          ✓
        </span>
        <h2 className="mt-5 text-2xl font-semibold tracking-tight text-cerion-paper">Thanks — we&apos;ve got it.</h2>
        <p className="mt-2 text-base leading-relaxed text-white/65">
          A person will reply by email, usually within two working days. Your reference is{" "}
          <span className="font-display text-cerion-paper">{status.ref}</span>.
        </p>
        <button
          type="button"
          onClick={() => {
            setMessage("");
            startedAt.current = Date.now();
            setStatus({ kind: "idle" });
          }}
          className="mt-6 text-sm font-medium text-white/70 underline-offset-4 hover:text-cerion-paper hover:underline"
        >
          Send another message
        </button>
      </div>
    );
  }

  const sending = status.kind === "sending";
  const tooShort = message.trim().length > 0 && message.trim().length < CONTACT_LIMITS.messageMin;
  return (
    <form onSubmit={onSubmit} className="relative rounded-2xl bg-white/[0.03] p-6 ring-1 ring-white/[0.08] sm:p-8" aria-describedby="contact-privacy">
      <div className="grid gap-5 sm:grid-cols-2">
        <label className="block text-sm font-medium text-white/80">
          Name
          <input name="name" required maxLength={CONTACT_LIMITS.name} autoComplete="name" className={inputClass} placeholder="Ada Lovelace" />
        </label>
        <label className="block text-sm font-medium text-white/80">
          Work email
          <input name="email" type="email" required maxLength={CONTACT_LIMITS.email} autoComplete="email" inputMode="email" className={inputClass} placeholder="ada@studio.com" />
        </label>
        <label className="block text-sm font-medium text-white/80">
          Studio or company <span className="font-normal text-white/40">(optional)</span>
          <input name="company" maxLength={CONTACT_LIMITS.company} autoComplete="organization" className={inputClass} />
        </label>
        <label className="block text-sm font-medium text-white/80">
          Topic
          <select value={topic} onChange={(e) => setTopic(e.target.value as ContactTopic)} className={`${inputClass} [color-scheme:dark]`}>
            {CONTACT_TOPICS.map((t) => (
              <option key={t.id} value={t.id} className="bg-cerion-stage">
                {t.label}
              </option>
            ))}
          </select>
        </label>
      </div>
      {hint && <p className="mt-2 text-xs text-white/45">{hint}</p>}

      <label className="mt-5 block text-sm font-medium text-white/80">
        Message
        <textarea
          name="message"
          required
          minLength={CONTACT_LIMITS.messageMin}
          maxLength={CONTACT_LIMITS.messageMax}
          rows={6}
          value={message}
          onChange={(e) => setMessage(e.target.value)}
          aria-invalid={tooShort || undefined}
          className={`${inputClass} min-h-[9rem] resize-y leading-relaxed`}
          placeholder={topic === "security" ? "What you found, where, and how to reproduce it." : "How can we help?"}
        />
      </label>
      <p className="mt-1.5 flex justify-between text-xs text-white/40">
        <span>{tooShort ? `A little more detail, please (at least ${CONTACT_LIMITS.messageMin} characters).` : " "}</span>
        <span className="tabular-nums">
          {message.length}/{CONTACT_LIMITS.messageMax}
        </span>
      </p>

      {/* Honeypot: hidden from people and screen readers; bots fill every field they find. */}
      <div aria-hidden className="absolute -left-[10000px] h-px w-px overflow-hidden">
        <label>
          Website
          <input name="website" tabIndex={-1} autoComplete="off" />
        </label>
      </div>

      {TURNSTILE_ENABLED && (
        <div className="mt-5">
          <Turnstile onVerify={setCaptcha} theme="dark" resetSignal={captchaReset} />
        </div>
      )}

      <div className="mt-6 flex flex-col-reverse gap-4 sm:flex-row sm:items-center sm:justify-between">
        <p id="contact-privacy" className="text-xs leading-relaxed text-white/45 sm:max-w-sm">
          We use these details only to reply. See our <a href="/privacy" className="underline underline-offset-2 hover:text-white/70">Privacy Policy</a>.
        </p>
        <button
          type="submit"
          disabled={sending || (TURNSTILE_ENABLED && !captcha)}
          className="inline-flex h-12 shrink-0 items-center justify-center rounded-md bg-cerion-accent px-6 text-base font-semibold text-white transition-colors hover:bg-cerion-accent-dark disabled:cursor-not-allowed disabled:opacity-50"
        >
          {sending ? "Sending…" : "Send message"}
        </button>
      </div>
      <p role="alert" aria-live="polite" className="mt-4 min-h-[1.25rem] text-sm text-[#ff8a65]">
        {status.kind === "error" ? status.message : ""}
      </p>
    </form>
  );
}
