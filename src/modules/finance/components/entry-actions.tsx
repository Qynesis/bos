"use client";
import { useRouter } from "next/navigation";
import { Paperclip, PencilLine, Replace, Undo2 } from "lucide-react";
import { Button } from "@/platform/ui/button";
import { Input, Textarea } from "@/platform/ui/input";
import { ConfirmAction, F, FormSheet, type FormAction } from "@/platform/ui/form";
import { currencySymbol, formatMoney, toMajor } from "@/platform/money";
import { EntryFields, FilesField, type EntryDefaults, type EntryOptions } from "./entry-form";

type Result = { id: string; entryNo: number };

function ReasonField({ placeholder }: { placeholder: string }) {
  return (
    <F name="reason" label="Reason" hint="Kept with both entries for auditors. Say what was wrong.">
      <Textarea id="reason" name="reason" rows={2} required minLength={5} maxLength={500} placeholder={placeholder} />
    </F>
  );
}

export function EntryActions({
  entryNo,
  currency,
  effectiveMinor,
  canCorrect,
  canAttach,
  options,
  defaults,
  today,
  reverse,
  adjust,
  replace,
  attachFiles,
}: {
  entryNo: number;
  currency: string;
  effectiveMinor: number;
  canCorrect: boolean;
  canAttach: boolean;
  options: EntryOptions;
  defaults: EntryDefaults;
  today: string;
  reverse: FormAction<Result>;
  adjust: FormAction<Result>;
  replace: FormAction<Result>;
  attachFiles: FormAction<void>;
}) {
  const router = useRouter();
  const go = (r: Result) => router.push(`/manage/finance/ledger/${r.id}`);
  return (
    <>
      {canAttach && (
        <FormSheet
          title={`Attach files to #${entryNo}`}
          description="For a bill or slip that arrived later. Files are added; the entry itself doesn't change."
          trigger={
            <Button size="sm" variant="ghost">
              <Paperclip /> <span className="hidden sm:inline">Attach</span>
            </Button>
          }
          action={attachFiles}
          submitLabel="Attach"
        >
          <FilesField />
        </FormSheet>
      )}
      {canCorrect && (
        <>
          <FormSheet
            title={`Adjust #${entryNo}`}
            description={`It now stands at ${formatMoney(effectiveMinor, currency)}. Enter what it should be; BOS records the difference as an adjustment entry.`}
            trigger={
              <Button size="sm" variant="secondary">
                <PencilLine /> Adjust amount
              </Button>
            }
            action={adjust}
            submitLabel="Record adjustment"
            onSuccess={go}
          >
            <F name="amount" label={`Correct amount (${currencySymbol(currency)})`}>
              <Input id="amount" name="amount" inputMode="decimal" required className="num" autoComplete="off" placeholder={String(toMajor(effectiveMinor, currency))} />
            </F>
            <ReasonField placeholder="Bank charge of 250 wasn't included" />
          </FormSheet>
          <FormSheet
            title={`Replace #${entryNo}`}
            description="Use this when more than the amount is wrong (category, project, date, payee). BOS reverses this entry and records the corrected one, linked to it."
            trigger={
              <Button size="sm" variant="secondary">
                <Replace /> Replace
              </Button>
            }
            action={replace}
            submitLabel="Reverse and record"
            size="lg"
            onSuccess={go}
          >
            <EntryFields options={options} defaults={defaults} today={today} lockKind />
            <ReasonField placeholder="Booked on the wrong project" />
          </FormSheet>
          <ConfirmAction
            title={`Reverse #${entryNo}?`}
            description={`BOS records an equal and opposite entry of ${formatMoney(effectiveMinor, currency)} dated today. The original stays in the ledger, marked as reversed. This can't be undone.`}
            confirmLabel="Reverse entry"
            danger
            reason={{ label: "Reason", required: true, placeholder: "Payment bounced / recorded twice" }}
            action={reverse}
            onSuccess={go}
            trigger={
              <Button size="sm" variant="danger-plain">
                <Undo2 /> Reverse
              </Button>
            }
          />
        </>
      )}
    </>
  );
}
