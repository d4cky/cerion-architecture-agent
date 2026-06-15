"use client";

import { useEffect, useRef, useState } from "react";

export type ComparePickerOption = {
  id: string;
  label: string;
};

// Lightweight picker — options render only while open (avoids heavy native <select>).
export function CompareVersionPicker({
  side,
  value,
  options,
  onChange,
}: {
  side: "left" | "right";
  value: string;
  options: ComparePickerOption[];
  onChange: (id: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const selected = options.find((o) => o.id === value) ?? options[0];

  useEffect(() => {
    if (!open) return;
    const onDoc = (e: MouseEvent) => {
      if (!rootRef.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", onDoc);
    return () => document.removeEventListener("mousedown", onDoc);
  }, [open]);

  return (
    <div ref={rootRef} className="relative min-w-0">
      <span className="mb-1 block text-[10px] font-medium uppercase tracking-[0.12em] text-white/40">
        {side === "left" ? "Left" : "Right"}
      </span>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-haspopup="listbox"
        aria-expanded={open}
        className="flex h-10 w-full items-center justify-between gap-2 rounded-lg border border-white/15 bg-white/5 px-3 text-left text-sm text-white outline-none hover:border-white/25 focus-visible:border-white/30"
      >
        <span className="truncate">{selected?.label ?? "Select version"}</span>
        <span className="shrink-0 text-[10px] text-white/40">{open ? "▲" : "▼"}</span>
      </button>

      {open && (
        <ul
          role="listbox"
          className="absolute left-0 right-0 top-full z-40 mt-1 max-h-52 overflow-y-auto rounded-lg border border-white/15 bg-neutral-900 py-1 shadow-xl"
        >
          {options.map((o) => {
            const active = o.id === value;
            return (
              <li key={o.id} role="option" aria-selected={active}>
                <button
                  type="button"
                  onClick={() => { onChange(o.id); setOpen(false); }}
                  className={`flex w-full px-3 py-2 text-left text-sm transition-colors hover:bg-white/10 ${
                    active ? "bg-white/10 font-medium text-white" : "text-white/80"
                  }`}
                >
                  <span className="truncate">{o.label}</span>
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
