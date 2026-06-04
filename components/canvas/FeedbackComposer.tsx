"use client";

import { useState } from "react";

export function FeedbackComposer({
  disabled,
  onSubmit,
}: {
  disabled: boolean;
  onSubmit: (instruction: string) => void;
}) {
  const [text, setText] = useState("");

  return (
    <div className="flex flex-col gap-2">
      <label className="text-xs font-medium text-neutral-500">Revise</label>
      <textarea
        value={text}
        onChange={(e) => setText(e.target.value)}
        placeholder="Describe the change… e.g. 'white marble island, warmer evening lighting'"
        rows={3}
        disabled={disabled}
        className="resize-none rounded-lg border border-neutral-300 p-2.5 text-sm transition-colors focus:border-neutral-500 focus:outline-none focus:ring-1 focus:ring-neutral-400 disabled:bg-neutral-50 disabled:text-neutral-400"
      />
      <button
        disabled={disabled || !text.trim()}
        onClick={() => {
          onSubmit(text.trim());
          setText("");
        }}
        className="min-h-[44px] rounded-lg bg-neutral-900 px-3 py-2.5 text-sm font-medium text-white transition-transform active:scale-[0.98] disabled:opacity-40 disabled:active:scale-100"
      >
        {disabled ? "Generating…" : "Generate"}
      </button>
    </div>
  );
}
