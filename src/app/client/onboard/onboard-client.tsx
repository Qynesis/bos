"use client";
import { useState } from "react";
import { IntakeForm } from "@/modules/clients/components/intake-form";
import { submitClientModeIntake } from "./actions";

export function OnboardClient({ known, clientId }: { known: { kind: "INDIVIDUAL" | "ORGANIZATION"; name: string; email?: string | null; phone?: string | null } | null; clientId: string | null }) {
  const [round, setRound] = useState(0);
  return <IntakeForm key={round} known={known} submit={(v) => submitClientModeIntake(v, clientId)} onDone={() => setRound((r) => r + 1)} />;
}
