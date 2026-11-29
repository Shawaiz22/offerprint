import type { ReactNode } from "react";

interface PageHeaderProps {
  title: string;
  subtitle?: string;
  code?: string;
  meta?: string;
  actions?: ReactNode;
}

/** Letterhead-style page header with a crisp top rule, quiet metadata, and action slot. */
export function PageHeader({ title, subtitle, code, meta, actions }: PageHeaderProps) {
  return (
    <div className="border-t-2 border-ink border-b border-b-rule bg-sheet px-5 py-4 rounded-b-[8px]">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="max-w-[68ch] space-y-1">
          {code || meta ? (
            <div className="flex flex-wrap items-center gap-3 text-[12.8px] text-muted-ink">
              {code ? <span className="font-mono text-ink">{code}</span> : null}
              {meta ? <span>{meta}</span> : null}
            </div>
          ) : null}
          <h1 className="text-[25px] font-semibold leading-tight tracking-tight text-ink">
            {title}
          </h1>
          {subtitle ? <p className="text-[14px] text-muted-ink">{subtitle}</p> : null}
        </div>
        {actions ? <div className="flex flex-wrap items-center gap-2">{actions}</div> : null}
      </div>
    </div>
  );
}
