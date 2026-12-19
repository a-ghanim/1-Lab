import type { ReactNode } from "react";

/** One setting: what it is (and its current value) on the left, one action on the right. Stacks on phone. */
export function Row({ label, detail, children }: { label: ReactNode; detail?: ReactNode; children?: ReactNode }) {
  return (
    <div className="flex flex-col gap-3 py-4 sm:flex-row sm:items-center sm:justify-between sm:gap-6">
      <div className="min-w-0">
        <div className="text-sm font-medium">{label}</div>
        {detail && <div className="mt-0.5 text-sm text-muted-foreground [overflow-wrap:anywhere]">{detail}</div>}
      </div>
      {children && <div className="flex shrink-0 flex-wrap gap-2 [&>*]:w-full sm:[&>*]:w-auto">{children}</div>}
    </div>
  );
}
