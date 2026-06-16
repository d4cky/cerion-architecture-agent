"use client";

export default function Error({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <main className="flex min-h-screen items-center justify-center bg-neutral-50 px-4">
      <div className="w-full max-w-md rounded-xl border border-neutral-200 bg-white p-5 shadow-sm">
        <p className="text-sm font-semibold text-neutral-950">Something went wrong</p>
        <p className="mt-2 text-sm leading-relaxed text-neutral-500">
          The canvas hit an unexpected error. You can retry without leaving the project.
        </p>
        {error.digest && (
          <p className="mt-3 font-mono text-xs text-neutral-400">Digest: {error.digest}</p>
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
