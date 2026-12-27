import styles from "./company-experience.module.css"

export function CompanyListSkeleton({ variant = "feed", resultsOnly = false }: { variant?: "feed" | "directory"; resultsOnly?: boolean }) {
  const directory = variant === "directory"
  return (
    <div role="status" aria-label="正在加载公司" aria-busy="true">
      {directory && !resultsOnly && <div className="mb-6 h-12 animate-pulse rounded-xl bg-muted motion-reduce:animate-none" aria-hidden="true" />}
      <div data-testid={directory ? "directory-loading-grid" : undefined}
        className={directory ? styles.catalogGrid : undefined} aria-hidden="true">
        {Array.from({ length: directory ? 4 : 3 }, (_, row) => (
          <div key={row} className={`flex min-h-[98px] min-w-0 gap-2.5 ${directory ? styles.directoryCard : "border-t border-border py-3"}`}>
            <div className="size-9 shrink-0 animate-pulse rounded-lg bg-muted motion-reduce:animate-none" />
            <div className="min-w-0 flex-1 animate-pulse space-y-2 motion-reduce:animate-none">
              <div className="h-4 w-2/5 rounded bg-muted" />
              <div className="h-3 w-2/3 rounded bg-muted" />
              <div className="mt-3 flex justify-end gap-3">
                <div className="h-3 w-12 rounded bg-muted" />
                <div className="h-3 w-16 rounded bg-muted" />
              </div>
            </div>
          </div>
        ))}
      </div>
    </div>
  )
}
