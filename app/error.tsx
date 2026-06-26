"use client";

import { useEffect } from "react";

export default function Error({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  // Surface the real error to the browser console — Next.js strips messages from the prod
  // boundary, so without this a client-side throw is invisible. The on-screen message + digest
  // below give a non-technical user something to copy back to us, too.
  useEffect(() => {
    console.error("[app/error] boundary caught:", error);
  }, [error]);

  return (
    <main className="flex min-h-screen items-center justify-center bg-neutral-50 px-4">
      <div className="w-full max-w-md rounded-xl border border-neutral-200 bg-white p-5 shadow-sm">
        <p className="text-sm font-semibold text-neutral-950">Something went wrong</p>
        <p className="mt-2 text-sm leading-relaxed text-neutral-500">
          The canvas hit an unexpected error. You can retry without leaving the project.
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
          Try again
        </button>
      </div>
    </main>
  );
}
