"use client";

import { forwardRef, useId, useState } from "react";
import { Eye, EyeOff } from "lucide-react";

// Form primitives for the dark "stage" auth screens. Small radius, 1px hairlines, orange focus —
// the same tile language as the mark. Every field has a real <label>, an error slot wired to
// aria-describedby, and a 44px touch target.

export function FieldLabel({ htmlFor, children, aside }: { htmlFor: string; children: React.ReactNode; aside?: React.ReactNode }) {
  return (
    <div className="mb-1.5 flex items-baseline justify-between gap-3">
      <label htmlFor={htmlFor} className="text-[13px] font-medium text-white/80">
        {children}
      </label>
      {aside}
    </div>
  );
}

const inputCls =
  "block h-11 w-full rounded-md border bg-white/[0.04] px-3.5 text-[15px] text-cerion-paper placeholder:text-white/30 outline-none transition-[border-color,box-shadow,background-color] duration-200 focus:bg-white/[0.06] focus:border-cerion-accent focus:shadow-[0_0_0_3px_rgba(255,87,34,0.18)] disabled:opacity-50";

type InputProps = React.InputHTMLAttributes<HTMLInputElement> & {
  label: string;
  error?: string | null;
  hint?: React.ReactNode;
  aside?: React.ReactNode;
};

export const TextField = forwardRef<HTMLInputElement, InputProps>(function TextField(
  { label, error, hint, aside, id, className = "", ...rest },
  ref,
) {
  const autoId = useId();
  const fieldId = id ?? autoId;
  const describedBy = error ? `${fieldId}-error` : hint ? `${fieldId}-hint` : undefined;
  return (
    <div className={className}>
      <FieldLabel htmlFor={fieldId} aside={aside}>
        {label}
      </FieldLabel>
      <input
        ref={ref}
        id={fieldId}
        aria-invalid={!!error || undefined}
        aria-describedby={describedBy}
        className={`${inputCls} ${error ? "border-red-400/70" : "border-white/15"}`}
        {...rest}
      />
      {error ? (
        <p id={`${fieldId}-error`} className="mt-1.5 text-xs text-red-300">
          {error}
        </p>
      ) : hint ? (
        <div id={`${fieldId}-hint`} className="mt-1.5 text-xs text-white/45">
          {hint}
        </div>
      ) : null}
    </div>
  );
});

export const PasswordField = forwardRef<HTMLInputElement, Omit<InputProps, "type">>(function PasswordField(
  { label, error, hint, aside, id, className = "", ...rest },
  ref,
) {
  const [shown, setShown] = useState(false);
  const autoId = useId();
  const fieldId = id ?? autoId;
  const describedBy = error ? `${fieldId}-error` : hint ? `${fieldId}-hint` : undefined;
  return (
    <div className={className}>
      <FieldLabel htmlFor={fieldId} aside={aside}>
        {label}
      </FieldLabel>
      <div className="relative">
        <input
          ref={ref}
          id={fieldId}
          type={shown ? "text" : "password"}
          aria-invalid={!!error || undefined}
          aria-describedby={describedBy}
          className={`${inputCls} pr-11 ${error ? "border-red-400/70" : "border-white/15"}`}
          {...rest}
        />
        <button
          type="button"
          onClick={() => setShown((s) => !s)}
          aria-label={shown ? "Hide password" : "Show password"}
          aria-pressed={shown}
          className="absolute inset-y-0 right-0 flex w-11 items-center justify-center text-white/45 transition-colors hover:text-white/80"
        >
          {shown ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
        </button>
      </div>
      {error ? (
        <p id={`${fieldId}-error`} className="mt-1.5 text-xs text-red-300">
          {error}
        </p>
      ) : hint ? (
        <div id={`${fieldId}-hint`} className="mt-1.5 text-xs text-white/45">
          {hint}
        </div>
      ) : null}
    </div>
  );
});

/** Primary action. While busy, bricks tick across instead of a spinner. */
export function SubmitButton({
  busy,
  children,
  busyLabel,
  disabled,
  variant = "primary",
  ...rest
}: React.ButtonHTMLAttributes<HTMLButtonElement> & { busy?: boolean; busyLabel?: string; variant?: "primary" | "ghost" }) {
  const base =
    "relative inline-flex h-11 w-full items-center justify-center gap-2 rounded-md px-4 text-[15px] font-semibold transition-[background-color,transform,opacity] duration-200 active:scale-[0.99] disabled:cursor-not-allowed";
  const tone =
    variant === "primary"
      ? "bg-cerion-accent text-white hover:bg-cerion-accent-dark disabled:opacity-45"
      : "border border-white/15 bg-transparent text-cerion-paper hover:bg-white/[0.05] disabled:opacity-45";
  return (
    <button {...rest} disabled={disabled || busy} aria-busy={busy || undefined} className={`${base} ${tone}`}>
      {busy ? (
        <>
          <span className="flex items-end gap-[3px]" aria-hidden>
            <span className="h-1.5 w-1.5 animate-brick-bob rounded-[1px] bg-current [animation-delay:0ms]" />
            <span className="h-1.5 w-1.5 animate-brick-bob rounded-[1px] bg-current [animation-delay:150ms]" />
            <span className="h-1.5 w-1.5 animate-brick-bob rounded-[1px] bg-current [animation-delay:300ms]" />
          </span>
          <span>{busyLabel ?? "Working…"}</span>
        </>
      ) : (
        children
      )}
    </button>
  );
}

export function FormNotice({ tone, children }: { tone: "error" | "info" | "success" | "warn"; children: React.ReactNode }) {
  const cls = {
    error: "border-red-400/30 bg-red-500/10 text-red-200",
    info: "border-white/10 bg-white/[0.04] text-white/75",
    success: "border-emerald-400/30 bg-emerald-500/10 text-emerald-200",
    warn: "border-amber-400/30 bg-amber-500/10 text-amber-100",
  }[tone];
  return (
    <div role={tone === "error" ? "alert" : "status"} className={`animate-tile-in rounded-md border px-3.5 py-2.5 text-sm ${cls}`}>
      {children}
    </div>
  );
}

export function Divider({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex items-center gap-3 text-[11px] uppercase tracking-[0.16em] text-white/35">
      <span className="h-px flex-1 bg-white/10" />
      {children}
      <span className="h-px flex-1 bg-white/10" />
    </div>
  );
}
