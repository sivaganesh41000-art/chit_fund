import type { LucideIcon } from "lucide-react";

export function EmptyState({
  icon: Icon,
  title,
  description,
  action,
}: {
  icon: LucideIcon;
  title: string;
  description?: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="flex flex-col items-center px-6 py-16 text-center">
      <div className="relative mb-5">
        <div className="absolute inset-0 rounded-[1.75rem] bg-brand opacity-40 blur-2xl" aria-hidden />
        <div className="glass relative grid h-20 w-20 place-items-center rounded-[1.75rem]">
          <Icon className="h-9 w-9 text-brand-2" strokeWidth={1.75} />
        </div>
      </div>
      <h2 className="text-lg font-bold tracking-tight">{title}</h2>
      {description && <p className="mt-1.5 max-w-xs text-sm text-muted">{description}</p>}
      {action && <div className="mt-6">{action}</div>}
    </div>
  );
}
