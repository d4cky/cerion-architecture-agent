"use client";

export default function ProjectError({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <main className="flex min-h-screen items-center justify-center bg-neutral-50 px-4">
      <div className="w-full max-w-md rounded-xl border border-neutral-200 bg-white p-5 shadow-sm">
        <p className="text-sm font-semibold text-neutral-950">Project canvas could not render</p>
        <p className="mt-2 text-sm leading-relaxed text-neutral-500">
          Retry the canvas. Your saved versions are kept on the server.
        </p>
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
