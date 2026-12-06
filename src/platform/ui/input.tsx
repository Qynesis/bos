import { cn } from "./cn";

const base =
  "w-full rounded-control border border-line bg-surface px-3 text-body text-fg placeholder:text-fg-3 transition-[border-color,box-shadow] duration-150 focus:outline-none focus:border-accent focus:ring-3 focus:ring-accent-soft disabled:opacity-60 aria-[invalid=true]:border-danger aria-[invalid=true]:ring-danger-soft";

export function Input({ className, ...props }: React.ComponentProps<"input">) {
  return <input className={cn(base, "h-10", className)} {...props} />;
}

export function Textarea({ className, rows = 4, ...props }: React.ComponentProps<"textarea">) {
  return <textarea rows={rows} className={cn(base, "py-2.5 leading-[1.45] resize-y min-h-20", className)} {...props} />;
}

export function Select({ className, children, ...props }: React.ComponentProps<"select">) {
  return (
    <select
      className={cn(
        base,
        "select-chevron h-10 appearance-none pr-9",
        className,
      )}
      {...props}
    >
      {children}
    </select>
  );
}

export function Label({ className, ...props }: React.ComponentProps<"label">) {
  return <label className={cn("block text-subhead font-medium text-fg-2 mb-1.5", className)} {...props} />;
}

/** Label + control + hint/error. */
export function Field({
  label,
  hint,
  error,
  htmlFor,
  className,
  children,
  optional,
}: {
  label?: React.ReactNode;
  hint?: React.ReactNode;
  error?: string;
  htmlFor?: string;
  className?: string;
  optional?: boolean;
  children: React.ReactNode;
}) {
  return (
    <div className={cn("min-w-0", className)}>
      {label && (
        <Label htmlFor={htmlFor}>
          {label}
          {optional && <span className="font-normal text-fg-3"> (optional)</span>}
        </Label>
      )}
      {children}
      {error ? (
        <p className="mt-1.5 text-footnote text-danger" role="alert">
          {error}
        </p>
      ) : hint ? (
        <p className="mt-1.5 text-footnote text-fg-2">{hint}</p>
      ) : null}
    </div>
  );
}
