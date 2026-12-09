import { Children, cloneElement, isValidElement, useId, type ReactElement } from "react";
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

type ControlProps = { id?: string; "aria-describedby"?: string; "aria-invalid"?: React.AriaAttributes["aria-invalid"] };
const CONTROLS = new Set<unknown>([Input, Textarea, Select, "input", "textarea", "select"]);

/**
 * Label + control + hint/error. When the child is a single Input, Textarea or Select, the label, hint and error are
 * tied to it (id, aria-describedby, aria-invalid), so screen readers announce them and tapping the label focuses it.
 * Pass htmlFor when the control sits deeper inside the children.
 */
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
  const auto = useId();
  const only =
    Children.count(children) === 1 && isValidElement(children) && CONTROLS.has(children.type) ? (children as ReactElement<ControlProps>) : null;
  const controlId = only?.props.id ?? htmlFor ?? (only ? auto : undefined);
  const noteId = `${controlId ?? auto}-note`;
  const note = error || hint;
  const control = only
    ? cloneElement(only, {
        id: controlId,
        "aria-describedby": [only.props["aria-describedby"], note ? noteId : undefined].filter(Boolean).join(" ") || undefined,
        "aria-invalid": only.props["aria-invalid"] ?? (error ? true : undefined),
      })
    : children;
  return (
    <div className={cn("min-w-0", className)}>
      {label && (
        <Label htmlFor={controlId}>
          {label}
          {optional && <span className="font-normal text-fg-3"> (optional)</span>}
        </Label>
      )}
      {control}
      {error ? (
        <p id={noteId} className="mt-1.5 text-footnote text-danger" role="alert">
          {error}
        </p>
      ) : hint ? (
        <p id={noteId} className="mt-1.5 text-footnote text-fg-2">
          {hint}
        </p>
      ) : null}
    </div>
  );
}
