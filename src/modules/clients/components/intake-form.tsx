/**
 * Client-safe requirements form. Rendered in front of customers (client mode and public link):
 * it must only ever contain fields from `clientSafeIntakeInput`. No internal data is passed in or shown.
 */
import { useEffect, useRef, useState } from "react";
import { Building2, Check, User } from "lucide-react";
import { Button } from "@/platform/ui/button";
import { Field, Input, Select, Textarea } from "@/platform/ui/input";
import { cn } from "@/platform/ui/cn";
import type { ActionResult } from "@/platform/action";
import { BUDGET_RANGES } from "../schema";

type Values = Record<string, string>;
type Props = {
  submit: (values: Values) => Promise<ActionResult<unknown>>;
  /** Known identity (client mode for an existing client / link for a known client): name & kind are locked. */
  known?: { kind: "INDIVIDUAL" | "ORGANIZATION"; name: string; email?: string | null; phone?: string | null } | null;
  doneTitle?: string;
  doneText?: string;
  onDone?: () => void;
};

const steps = ["You", "Your project", "Review"] as const;

export function IntakeForm({ submit, known, doneTitle = "Thank you", doneText, onDone }: Props) {
  const [step, setStep] = useState(0);
  const [values, setValues] = useState<Values>({
    kind: known?.kind ?? "INDIVIDUAL",
    name: known?.name ?? "",
    email: known?.email ?? "",
    phone: known?.phone ?? "",
    budgetRange: BUDGET_RANGES[0],
  });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [done, setDone] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const firstRender = useRef(true);

  // A new step replaces the whole form: bring its heading into view and give it focus, so people on phones and
  // screen readers start at the top of the step instead of at the button they just pressed.
  useEffect(() => {
    if (firstRender.current) {
      firstRender.current = false;
      return;
    }
    const h = root.current?.querySelector<HTMLElement>("[data-step-heading]");
    h?.focus({ preventScroll: true });
    h?.scrollIntoView({ block: "start", behavior: "smooth" });
  }, [step]);

  /** After a failed check, put the cursor in the first field that needs attention. */
  const focusFirstError = () =>
    requestAnimationFrame(() => root.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus());

  const set = (k: string) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) => {
    setValues((v) => ({ ...v, [k]: e.target.value }));
    if (errors[k]) setErrors((x) => ({ ...x, [k]: "" }));
  };

  function validateStep(s: number): boolean {
    const e: Record<string, string> = {};
    if (s === 0) {
      if (!values.name?.trim()) e.name = values.kind === "ORGANIZATION" ? "Enter the organization's name." : "Enter your name.";
      if (values.kind === "ORGANIZATION" && !values.contactName?.trim()) e.contactName = "Who should we talk to?";
      if (!values.phone?.trim()) e.phone = "Enter a phone number.";
      if (values.email && !/^\S+@\S+\.\S+$/.test(values.email)) e.email = "Enter a valid email.";
    }
    if (s === 1) {
      if (!values.title?.trim()) e.title = "Give the project a short name.";
      if (!values.brief?.trim()) e.brief = "Tell us what you need.";
    }
    setErrors(e);
    if (Object.keys(e).length) focusFirstError();
    return Object.keys(e).length === 0;
  }

  async function onSubmit() {
    setPending(true);
    setFormError(null);
    const res = await submit(values);
    setPending(false);
    if (!res.ok) {
      setFormError(res.error);
      if (res.fields) {
        setErrors(res.fields);
        const first = Object.keys(res.fields)[0];
        if (["title", "brief", "features", "references", "desiredDeadline", "budgetRange"].includes(first)) setStep(1);
        else if (first) setStep(0);
        focusFirstError();
      }
      return;
    }
    setDone(true);
  }

  if (done) {
    return (
      <div className="mx-auto flex max-w-md flex-col items-center py-16 text-center animate-in fade-in zoom-in-95 duration-300">
        <span className="mb-6 flex size-20 items-center justify-center rounded-full bg-success text-white">
          <Check className="size-10" strokeWidth={2.5} />
        </span>
        <h2 className="text-large-title font-bold">{doneTitle}</h2>
        <p className="mt-3 text-headline font-normal text-fg-2">
          {doneText ?? "We've received your requirements. Our team will review them and get back to you with a quotation shortly."}
        </p>
        {onDone && (
          <Button size="lg" variant="secondary" className="mt-8" onClick={onDone}>
            Start another
          </Button>
        )}
      </div>
    );
  }

  return (
    <div ref={root} className="mx-auto w-full max-w-2xl">
      <ol className="mb-8 flex items-center gap-2" aria-label="Steps">
        {steps.map((s, i) => (
          <li key={s} className="flex flex-1 flex-col gap-2" aria-current={i === step ? "step" : undefined}>
            <span className={cn("h-1 rounded-full transition-colors duration-300", i <= step ? "bg-accent" : "bg-press")} />
            <span className={cn("text-subhead", i === step ? "font-semibold text-fg" : "text-fg-2")}>{s}</span>
          </li>
        ))}
      </ol>

      {step === 0 && (
        <div className="space-y-5">
          <h2 data-step-heading tabIndex={-1} className="scroll-mt-6 text-title font-bold outline-none">Tell us about you</h2>
          {!known && (
            <div className="grid grid-cols-2 gap-3" role="radiogroup" aria-label="Who is this for?">
              {(
                [
                  ["INDIVIDUAL", "Myself", "I'm ordering as a person", User],
                  ["ORGANIZATION", "A business", "Company, shop or institution", Building2],
                ] as const
              ).map(([k, label, hint, Icon]) => (
                <button
                  key={k}
                  type="button"
                  role="radio"
                  aria-checked={values.kind === k}
                  onClick={() => setValues((v) => ({ ...v, kind: k }))}
                  className={cn(
                    "flex items-start gap-3 rounded-group border-2 p-4 text-left transition-colors",
                    values.kind === k ? "border-accent bg-accent-soft" : "border-separator bg-surface hover:bg-hover",
                  )}
                >
                  <Icon className={cn("mt-0.5 size-6 shrink-0", values.kind === k ? "text-accent" : "text-fg-2")} />
                  <span>
                    <span className="block text-headline font-semibold">{label}</span>
                    <span className="block text-subhead text-fg-2">{hint}</span>
                  </span>
                </button>
              ))}
            </div>
          )}
          <Field label={values.kind === "ORGANIZATION" ? "Business name" : "Your name"} error={errors.name}>
            <Input value={values.name ?? ""} onChange={set("name")} autoComplete={values.kind === "ORGANIZATION" ? "organization" : "name"} disabled={Boolean(known)} className="h-12 text-headline font-normal" aria-invalid={Boolean(errors.name)} />
          </Field>
          {values.kind === "ORGANIZATION" && (
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Contact person" error={errors.contactName}>
                <Input value={values.contactName ?? ""} onChange={set("contactName")} autoComplete="name" className="h-12" aria-invalid={Boolean(errors.contactName)} />
              </Field>
              <Field label="Their role" optional>
                <Input value={values.contactDesignation ?? ""} onChange={set("contactDesignation")} autoComplete="organization-title" placeholder="e.g. Owner, Manager" className="h-12" />
              </Field>
            </div>
          )}
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Phone" error={errors.phone}>
              <Input type="tel" inputMode="tel" value={values.phone ?? ""} onChange={set("phone")} autoComplete="tel" placeholder="+880" className="h-12" aria-invalid={Boolean(errors.phone)} />
            </Field>
            <Field label="WhatsApp" optional hint="Leave empty if it's the same number.">
              <Input type="tel" inputMode="tel" value={values.whatsapp ?? ""} onChange={set("whatsapp")} autoComplete="tel" className="h-12" />
            </Field>
          </div>
          <Field label="Email" optional error={errors.email}>
            <Input type="email" inputMode="email" value={values.email ?? ""} onChange={set("email")} autoComplete="email" className="h-12" aria-invalid={Boolean(errors.email)} />
          </Field>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Address" optional>
              <Input value={values.address ?? ""} onChange={set("address")} autoComplete="street-address" className="h-12" />
            </Field>
            <Field label="Website or Facebook page" optional error={errors.website}>
              <Input inputMode="url" value={values.website ?? ""} onChange={set("website")} autoComplete="url" className="h-12" />
            </Field>
          </div>
        </div>
      )}

      {step === 1 && (
        <div className="space-y-5">
          <h2 data-step-heading tabIndex={-1} className="scroll-mt-6 text-title font-bold outline-none">What do you need?</h2>
          <Field label="Project name" error={errors.title} hint="A short name, e.g. “Online shoe store”.">
            <Input value={values.title ?? ""} onChange={set("title")} className="h-12 text-headline font-normal" aria-invalid={Boolean(errors.title)} />
          </Field>
          <Field label="Describe what you need" error={errors.brief}>
            <Textarea rows={5} value={values.brief ?? ""} onChange={set("brief")} placeholder="What should it do? Who will use it?" aria-invalid={Boolean(errors.brief)} />
          </Field>
          <Field label="Must-have features" optional hint="One per line.">
            <Textarea rows={4} value={values.features ?? ""} onChange={set("features")} placeholder={"Online payment\nOrder notifications\nAdmin panel"} />
          </Field>
          <Field label="Examples you like" optional hint="Websites, apps or Drive links that show what you have in mind.">
            <Textarea rows={2} value={values.references ?? ""} onChange={set("references")} />
          </Field>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="When do you need it?" optional>
              <Input type="date" value={values.desiredDeadline ?? ""} onChange={set("desiredDeadline")} className="h-12" />
            </Field>
            <Field label="Budget (BDT)" optional>
              <Select value={values.budgetRange ?? ""} onChange={set("budgetRange")} className="h-12">
                {BUDGET_RANGES.map((b) => (
                  <option key={b}>{b}</option>
                ))}
              </Select>
            </Field>
          </div>
        </div>
      )}

      {step === 2 && (
        <div className="space-y-5">
          <h2 data-step-heading tabIndex={-1} className="scroll-mt-6 text-title font-bold outline-none">Check your details</h2>
          <div className="inset-rows overflow-hidden rounded-group border border-separator bg-surface">
            {[
              [values.kind === "ORGANIZATION" ? "Business" : "Name", values.name],
              values.kind === "ORGANIZATION" ? ["Contact", [values.contactName, values.contactDesignation].filter(Boolean).join(", ")] : null,
              ["Phone", values.phone],
              ["Email", values.email],
              ["Project", values.title],
              ["Needs", values.brief],
              ["Features", values.features],
              ["Examples", values.references],
              ["Needed by", values.desiredDeadline],
              ["Budget", values.budgetRange],
            ]
              .filter((r): r is string[] => Boolean(r && r[1]))
              .map(([k, v]) => (
                <div key={k} className="flex gap-4 px-4 py-3">
                  <span className="w-24 shrink-0 text-body text-fg-2">{k}</span>
                  <span className="min-w-0 flex-1 whitespace-pre-wrap break-words text-body">{v}</span>
                </div>
              ))}
          </div>
          {formError && (
            <p role="alert" className="rounded-group bg-danger-soft px-4 py-3 text-body text-danger">
              {formError}
            </p>
          )}
        </div>
      )}

      {/* Honeypot: hidden from people, filled by bots. */}
      <input type="text" name="company_website" tabIndex={-1} autoComplete="off" className="hidden" aria-hidden value={values.company_website ?? ""} onChange={set("company_website")} />

      <div className="mt-10 flex items-center justify-between gap-3">
        {step > 0 ? (
          <Button variant="secondary" size="lg" onClick={() => setStep(step - 1)}>
            Back
          </Button>
        ) : (
          <span />
        )}
        {step < 2 ? (
          <Button size="lg" onClick={() => validateStep(step) && setStep(step + 1)}>
            Continue
          </Button>
        ) : (
          <Button size="lg" pending={pending} onClick={onSubmit}>
            Send requirements
          </Button>
        )}
      </div>
    </div>
  );
}
