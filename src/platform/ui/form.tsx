"use client";
import { createContext, useContext, useId, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Check, Copy } from "lucide-react";
import type { ActionResult } from "@/platform/action";
import { Button, type ButtonProps } from "./button";
import { Field, Textarea } from "./input";
import { Dialog, Sheet } from "./sheet";
import { cn } from "./cn";

type Errors = Record<string, string>;
const ErrorsCtx = createContext<Errors>({});

/** Field wired to the surrounding ActionForm's errors by name. */
export function F({ name, ...props }: Omit<React.ComponentProps<typeof Field>, "error"> & { name: string }) {
  const errors = useContext(ErrorsCtx);
  return <Field {...props} htmlFor={props.htmlFor ?? name} error={errors[name]} />;
}

export function useFormErrors() {
  return useContext(ErrorsCtx);
}

export type FormAction<T> = (form: FormData) => Promise<ActionResult<T>>;

/**
 * Submits a server action that returns ActionResult: shows field errors inline, a toast on success, refreshes the
 * route's server data. One behaviour for every form in BOS.
 */
export function ActionForm<T>({
  action,
  onSuccess,
  children,
  className,
  id,
  reset = false,
  refresh = true,
}: {
  action: FormAction<T>;
  onSuccess?: (data: T) => void;
  children: React.ReactNode;
  className?: string;
  id?: string;
  reset?: boolean;
  refresh?: boolean;
}) {
  const router = useRouter();
  const [errors, setErrors] = useState<Errors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const ref = useRef<HTMLFormElement>(null);
  return (
    <ErrorsCtx.Provider value={errors}>
      <form
        id={id}
        ref={ref}
        className={className}
        aria-busy={pending}
        onSubmit={(e) => {
          e.preventDefault();
          const fd = new FormData(e.currentTarget);
          start(async () => {
            const res = await action(fd);
            if (res.ok) {
              setErrors({});
              setFormError(null);
              if (res.message) toast.success(res.message);
              if (reset) ref.current?.reset();
              if (refresh) router.refresh();
              onSuccess?.(res.data);
            } else {
              setErrors(res.fields ?? {});
              setFormError(res.error);
              if (!res.fields || !Object.keys(res.fields).length) toast.error(res.error);
            }
          });
        }}
      >
        <fieldset disabled={pending} className="contents">
          {children}
        </fieldset>
        {formError && Object.keys(errors).length > 0 && (
          <p role="alert" className="mt-3 text-subhead text-danger">
            {formError}
          </p>
        )}
      </form>
    </ErrorsCtx.Provider>
  );
}

/** A create/edit sheet whose footer submits the inner ActionForm. */
export function FormSheet<T>({
  title,
  description,
  trigger,
  action,
  submitLabel,
  children,
  size,
  open: controlledOpen,
  onOpenChange,
  onSuccess,
  danger,
}: {
  title: React.ReactNode;
  description?: React.ReactNode;
  trigger?: React.ReactNode;
  action: FormAction<T>;
  submitLabel: string;
  children: React.ReactNode;
  size?: "md" | "lg";
  open?: boolean;
  onOpenChange?: (o: boolean) => void;
  onSuccess?: (data: T) => void;
  danger?: boolean;
}) {
  const [own, setOwn] = useState(false);
  const open = controlledOpen ?? own;
  const setOpen = onOpenChange ?? setOwn;
  const formId = `f${useId().replace(/:/g, "")}`;
  const [pending, setPending] = useState(false);
  return (
    <Sheet
      open={open}
      onOpenChange={setOpen}
      title={title}
      description={description}
      trigger={trigger}
      size={size}
      footer={
        <>
          <Button type="button" variant="secondary" onClick={() => setOpen(false)}>
            Cancel
          </Button>
          <Button type="submit" form={formId} variant={danger ? "danger" : "primary"} pending={pending}>
            {submitLabel}
          </Button>
        </>
      }
    >
      <ActionForm
        id={formId}
        action={async (fd) => {
          setPending(true);
          try {
            return await action(fd);
          } finally {
            setPending(false);
          }
        }}
        onSuccess={(d) => {
          setOpen(false);
          onSuccess?.(d);
        }}
      >
        <div className="space-y-4">{children}</div>
      </ActionForm>
    </Sheet>
  );
}

/** Runs an action after a confirmation dialog, optionally asking for a reason (sent as "reason"). */
export function ConfirmAction<T>({
  trigger,
  title,
  description,
  confirmLabel,
  action,
  reason,
  danger,
  onSuccess,
}: {
  trigger: React.ReactNode;
  title: string;
  description?: React.ReactNode;
  confirmLabel: string;
  action: FormAction<T>;
  reason?: { label: string; required?: boolean; placeholder?: string };
  danger?: boolean;
  onSuccess?: (data: T) => void;
}) {
  const [open, setOpen] = useState(false);
  const [pending, setPending] = useState(false);
  const formId = `c${useId().replace(/:/g, "")}`;
  return (
    <Dialog
      open={open}
      onOpenChange={setOpen}
      trigger={trigger}
      title={title}
      description={description}
      footer={
        <>
          <Button variant="secondary" onClick={() => setOpen(false)}>
            Cancel
          </Button>
          <Button type="submit" form={formId} variant={danger ? "danger" : "primary"} pending={pending}>
            {confirmLabel}
          </Button>
        </>
      }
    >
      <ActionForm
        id={formId}
        action={async (fd) => {
          setPending(true);
          try {
            return await action(fd);
          } finally {
            setPending(false);
          }
        }}
        onSuccess={(d) => {
          setOpen(false);
          onSuccess?.(d);
        }}
      >
        {reason ? (
          <F name="reason" label={reason.label}>
            <Textarea id="reason" name="reason" rows={3} required={reason.required} placeholder={reason.placeholder} />
          </F>
        ) : (
          <span />
        )}
      </ActionForm>
    </Dialog>
  );
}

/** Runs an action on click (no form), with a toast. */
export function ActionButton<T>({
  action,
  children,
  onSuccess,
  ...props
}: Omit<ButtonProps, "onClick" | "action"> & { action: () => Promise<ActionResult<T>>; onSuccess?: (data: T) => void }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  return (
    <Button
      {...props}
      pending={pending}
      onClick={() =>
        start(async () => {
          const res = await action();
          if (res.ok) {
            if (res.message) toast.success(res.message);
            router.refresh();
            onSuccess?.(res.data);
          } else toast.error(res.error);
        })
      }
    >
      {children}
    </Button>
  );
}

export function CopyButton({ value, label = "Copy link", className, size = "sm", variant = "secondary" }: { value: string; label?: string; className?: string; size?: ButtonProps["size"]; variant?: ButtonProps["variant"] }) {
  const [done, setDone] = useState(false);
  return (
    <Button
      type="button"
      size={size}
      variant={variant}
      className={className}
      onClick={async () => {
        await navigator.clipboard.writeText(value);
        setDone(true);
        toast.success("Copied");
        setTimeout(() => setDone(false), 1800);
      }}
    >
      {done ? <Check /> : <Copy />}
      {label}
    </Button>
  );
}

/** wa.me link: opens WhatsApp (app or web) with the message ready to send from this browser. */
export function whatsappUrl(phone: string | null | undefined, text: string) {
  const digits = (phone ?? "").replace(/[^\d]/g, "");
  // Bangladeshi local numbers (01XXXXXXXXX) → 8801XXXXXXXXX.
  const intl = digits.startsWith("01") && digits.length === 11 ? `88${digits}` : digits;
  return `https://wa.me/${intl}?text=${encodeURIComponent(text)}`;
}

export function WhatsAppButton({ phone, text, label = "Send on WhatsApp", className, size = "sm" }: { phone?: string | null; text: string; label?: string; className?: string; size?: ButtonProps["size"] }) {
  return (
    <Button asChild size={size} variant="secondary" className={cn(className)}>
      <a href={whatsappUrl(phone, text)} target="_blank" rel="noopener noreferrer">
        <svg viewBox="0 0 24 24" aria-hidden className="fill-[#25D366]">
          <path d="M12.04 2C6.58 2 2.13 6.45 2.13 11.91c0 1.75.46 3.45 1.32 4.95L2.05 22l5.25-1.38a9.9 9.9 0 0 0 4.74 1.21h.01c5.46 0 9.9-4.45 9.9-9.91A9.9 9.9 0 0 0 12.04 2Zm5.8 14.13c-.24.68-1.42 1.3-1.95 1.35-.5.05-.98.24-3.3-.69-2.8-1.1-4.56-3.96-4.7-4.15-.14-.18-1.12-1.49-1.12-2.85 0-1.35.71-2.02.96-2.3.25-.27.55-.34.73-.34h.52c.17 0 .4-.06.62.48.24.56.8 1.94.87 2.08.07.14.12.3.02.48-.1.18-.14.3-.28.46l-.42.49c-.14.14-.28.29-.12.57.16.27.72 1.18 1.54 1.91 1.06.94 1.95 1.24 2.23 1.38.28.14.44.12.6-.07.17-.2.7-.82.89-1.1.18-.27.37-.23.62-.14.25.09 1.6.76 1.88.9.27.13.45.2.52.32.07.12.07.68-.17 1.35Z" />
        </svg>
        {label}
      </a>
    </Button>
  );
}
