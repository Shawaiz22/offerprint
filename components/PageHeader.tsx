import type { ReactNode } from "react";

interface PageHeaderProps {
  title: string;
  subtitle?: string;
  code?: string;
  actions?: ReactNode;
}

/** Consistent page header enforcing typographic hierarchy and comfortable line lengths. */
export function PageHeader({ title, subtitle, code, actions }: PageHeaderProps) {
  return (
    <div className="flex flex-wrap items-start justify-between gap-4 border-b border-rule pb-5">
      <div className="max-w-[68ch] space-y-1">
        {code ? <p className="font-mono text-[13px] text-muted-ink">{code}</p> : null}
        <h1 className="text-[25px] font-semibold leading-tight tracking-tight text-ink">
          {title}
        </h1>
        {subtitle ? <p className="text-[14px] text-muted-ink">{subtitle}</p> : null}
      </div>
      {actions ? <div className="flex flex-wrap items-center gap-2">{actions}</div> : null}
    </div>
  );
}
