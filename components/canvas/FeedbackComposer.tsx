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
      <textarea
        value={text}
        onChange={(e) => setText(e.target.value)}
        placeholder="Describe the change… e.g. 'white marble island, warmer evening lighting'"
        rows={3}
        className="rounded border border-neutral-300 p-2 text-sm"
      />
      <button
        disabled={disabled || !text.trim()}
        onClick={() => {
          onSubmit(text.trim());
          setText("");
        }}
        className="rounded bg-neutral-900 px-3 py-2 text-sm text-white disabled:opacity-40"
      >
        Generate
      </button>
    </div>
  );
}
