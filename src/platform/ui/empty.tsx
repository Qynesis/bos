import { cn } from "./cn";

/** Empty state: what this place is for and the one action that fills it. */
export function Empty({ icon, title, children, action, className }: { icon?: React.ReactNode; title: string; children?: React.ReactNode; action?: React.ReactNode; className?: string }) {
  return (
    <div className={cn("flex flex-col items-center justify-center px-6 py-14 text-center", className)}>
      {icon && <div className="mb-4 text-fg-3 [&_svg]:size-9 [&_svg]:stroke-[1.5]">{icon}</div>}
      <p className="text-headline font-semibold text-fg">{title}</p>
      {children && <p className="mt-1.5 max-w-sm text-body text-fg-2">{children}</p>}
      {action && <div className="mt-5">{action}</div>}
    </div>
  );
}
