"use client";
import { ClipboardCheck } from "lucide-react";
import { Button } from "@/platform/ui/button";
import { Input, Select, Textarea } from "@/platform/ui/input";
import { F, FormSheet, type FormAction } from "@/platform/ui/form";

export function ReviewIntakeButton({
  action,
  values,
}: {
  action: FormAction<void>;
  values: { status: string; internalNotes: string | null; internalEstimate: string | null };
}) {
  return (
    <FormSheet
      title="Review requirements"
      description="Internal. The client never sees this review."
      trigger={
        <Button size="sm" variant="secondary">
          <ClipboardCheck /> Review
        </Button>
      }
      action={action}
      submitLabel="Save review"
    >
      <F name="status" label="Status">
        <Select id="status" name="status" defaultValue={values.status}>
          <option value="NEW">New</option>
          <option value="REVIEWED">Reviewed</option>
          <option value="CONVERTED">Project created</option>
          <option value="DROPPED">Dropped</option>
        </Select>
      </F>
      <F name="internalEstimate" label="Our estimate" optional hint="Rough effort or price range for the quotation">
        <Input id="internalEstimate" name="internalEstimate" defaultValue={values.internalEstimate ?? ""} placeholder="e.g. 3 weeks, BDT 1,20,000 – 1,50,000" />
      </F>
      <F name="internalNotes" label="Notes" optional>
        <Textarea id="internalNotes" name="internalNotes" rows={6} defaultValue={values.internalNotes ?? ""} />
      </F>
    </FormSheet>
  );
}
