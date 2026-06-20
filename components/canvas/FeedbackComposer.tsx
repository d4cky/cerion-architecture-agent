"use client";

import { useState } from "react";

// Short starter prompts the user can tap to fill the box quickly.
const QUICK_PROMPTS = [
  "warmer evening lighting",
  "white marble island",
  "add greenery / plants",
  "more natural daylight",
  "minimalist, less clutter",
];

const MAX_CHARS = 500;

export function FeedbackComposer({
  disabled,
  onSubmit,
}: {
  disabled: boolean;
  onSubmit: (instruction: string) => void;
}) {
  const [text, setText] = useState("");

  const trimmed = text.trim();
  const canSubmit = !disabled && trimmed.length > 0;

  function submit() {
    if (!canSubmit) return;
    onSubmit(trimmed);
    setText("");
  }

  // Append a quick prompt, joining with a comma if there is already text.
  function addPrompt(prompt: string) {
    setText((prev) => {
      const base = prev.trim();
      if (!base) return prompt;
      if (base.toLowerCase().includes(prompt.toLowerCase())) return base;
      return `${base}, ${prompt}`;
    });
  }

  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-center justify-between">
        <label htmlFor="revise-input" className="text-xs font-medium text-neutral-500">
          Revise
        </label>
        <span
          className={`text-[10px] tabular-nums ${
            text.length > MAX_CHARS ? "text-red-500" : "text-neutral-400"
          }`}
        >
          {text.length}/{MAX_CHARS}
        </span>
      </div>

      <textarea
        id="revise-input"
        value={text}
        onChange={(e) => setText(e.target.value.slice(0, MAX_CHARS))}
        onKeyDown={(e) => {
          // Cmd/Ctrl + Enter submits without leaving the keyboard.
          if ((e.metaKey || e.ctrlKey) && e.key === "Enter") {
            e.preventDefault();
            submit();
          }
        }}
        placeholder="Describe the change… e.g. 'white marble island, warmer evening lighting'"
        rows={3}
        disabled={disabled}
        className="resize-none rounded-lg border border-neutral-300 p-2.5 text-sm leading-relaxed transition-colors focus:border-neutral-500 focus:outline-none focus:ring-1 focus:ring-neutral-400 disabled:bg-neutral-50 disabled:text-neutral-400"
      />

      {/* Tap-to-add starter prompts */}
      <div className="flex flex-wrap gap-1.5">
        {QUICK_PROMPTS.map((p) => (
          <button
            key={p}
            type="button"
            disabled={disabled}
            onClick={() => addPrompt(p)}
            className="rounded-full border border-neutral-200 bg-neutral-50 px-2.5 py-1 text-[11px] text-neutral-600 transition-colors hover:border-neutral-300 hover:bg-neutral-100 disabled:opacity-40"
          >
            + {p}
          </button>
        ))}
      </div>

      <button
        type="button"
        disabled={!canSubmit}
        onClick={submit}
        className="group flex min-h-[44px] items-center justify-center gap-2 rounded-lg bg-cerion-accent px-3 py-2.5 text-sm font-medium text-white transition-transform hover:bg-cerion-accent-dark active:scale-[0.98] disabled:opacity-40 disabled:active:scale-100"
      >
        {disabled ? (
          <>
            <span className="font-display tracking-tight">Generating</span>
            <span className="flex items-end gap-[3px] pb-[3px]" aria-hidden>
              <span className="h-1.5 w-1.5 rounded-[1px] bg-white animate-brick-bob [animation-delay:0ms]" />
              <span className="h-1.5 w-1.5 rounded-[1px] bg-white animate-brick-bob [animation-delay:150ms]" />
              <span className="h-1.5 w-1.5 rounded-[1px] bg-white animate-brick-bob [animation-delay:300ms]" />
            </span>
          </>
        ) : (
          <>
            Generate
            <kbd className="hidden rounded bg-white/15 px-1.5 py-0.5 text-[10px] font-normal text-white/80 sm:inline">
              ⌘↵
            </kbd>
          </>
        )}
      </button>
    </div>
  );
}
