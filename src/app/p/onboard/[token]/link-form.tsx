"use client";
import { IntakeForm } from "@/modules/clients/components/intake-form";
import { submitPublicIntake } from "./actions";

export function LinkForm({ token, known }: { token: string; known: { kind: "INDIVIDUAL" | "ORGANIZATION"; name: string; email?: string | null; phone?: string | null } | null }) {
  return <IntakeForm known={known} submit={(v) => submitPublicIntake(token, v)} />;
}
