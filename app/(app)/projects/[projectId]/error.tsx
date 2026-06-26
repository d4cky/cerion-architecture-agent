"use client";

import { useEffect } from "react";

export default function ProjectError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  // This route-level boundary catches crashes from the project canvas BEFORE the root
  // app/error.tsx ever sees them (Next.js uses the closest boundary). So the diagnostics
  // have to live here too — log the real error to the console and print the message +
  // digest on screen, otherwise a client-side throw in the canvas stays invisible.
  useEffect(() => {
    console.error("[projects/[projectId]/error] canvas boundary caught:", error);
  }, [error]);

  return (
    <main className="flex min-h-screen items-center justify-center bg-neutral-50 px-4">
      <div className="w-full max-w-md rounded-xl border border-neutral-200 bg-white p-5 shadow-sm">
        <p className="text-sm font-semibold text-neutral-950">Project canvas could not render</p>
        <p className="mt-2 text-sm leading-relaxed text-neutral-500">
          Retry the canvas. Your saved versions are kept on the server.
        </p>
        {error.message && (
          <p className="mt-3 break-words rounded-lg bg-neutral-50 px-3 py-2 font-mono text-xs text-neutral-600">
            {error.message}
          </p>
        )}
        {error.digest && (
          <p className="mt-2 font-mono text-xs text-neutral-400">Digest: {error.digest}</p>
        )}
        <button
          type="button"
          onClick={reset}
          className="mt-4 min-h-[40px] rounded-lg bg-neutral-900 px-4 text-sm font-medium text-white hover:bg-neutral-800"
        >
          Retry
        </button>
      </div>
    </main>
  );
}
