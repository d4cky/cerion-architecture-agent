import { Skeleton } from "@/components/ui/Skeleton";

export function ProjectCanvasSkeleton() {
  return (
    <main className="mx-auto max-w-6xl animate-fade-scale-in p-4 sm:p-6">
      <Skeleton className="mb-4 h-6 w-48" />
      <div className="grid gap-6 lg:grid-cols-[1fr_300px]">
        <Skeleton className="aspect-[4/3] w-full rounded-xl" />
        <div className="flex flex-col gap-4">
          <Skeleton className="h-20 w-full" />
          <Skeleton className="h-24 w-full" />
          <Skeleton className="h-16 w-full" />
        </div>
      </div>
    </main>
  );
}
