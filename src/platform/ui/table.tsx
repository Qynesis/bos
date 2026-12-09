import { cn } from "./cn";

/** Dense data table inside a grouped surface. Use for lists with several comparable columns (ledger, invoices). */
export function Table({ className, children }: { className?: string; children: React.ReactNode }) {
  return (
    // `relative` keeps absolutely positioned content (sr-only labels, whole-row links) inside the scroll box; without
    // it they are placed against the page and make a phone screen scroll sideways.
    <div className={cn("relative overflow-x-auto rounded-group border border-separator bg-surface scrollbar-thin", className)}>
      <table className="w-full border-collapse text-body">{children}</table>
    </div>
  );
}
export function THead({ children }: { children: React.ReactNode }) {
  return <thead className="text-left text-subhead text-fg-2 [&_th]:h-10 [&_th]:px-4 [&_th]:font-medium [&_th]:whitespace-nowrap [&_tr]:border-b [&_tr]:border-separator">{children}</thead>;
}
export function TBody({ children }: { children: React.ReactNode }) {
  return <tbody className="[&_tr+tr]:border-t [&_tr+tr]:border-separator [&_td]:px-4 [&_td]:py-3 [&_td]:align-top">{children}</tbody>;
}
export function TR({ className, ...props }: React.ComponentProps<"tr">) {
  return <tr className={cn("transition-colors hover:bg-hover", className)} {...props} />;
}
