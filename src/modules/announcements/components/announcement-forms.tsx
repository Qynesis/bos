"use client";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Check, Megaphone } from "lucide-react";
import type { ActionResult } from "@/platform/action";
import { Button } from "@/platform/ui/button";
import { Input, Select, Textarea } from "@/platform/ui/input";
import { Switch } from "@/platform/ui/controls";
import { ActionButton, F, FormSheet, type FormAction } from "@/platform/ui/form";
import type { Audience } from "../schema";

type Options = { company: boolean; departments: { id: string; name: string }[]; projects: { id: string; name: string; code: string }[] };

export function NewAnnouncementButton({ action, options, today, maxPin }: { action: FormAction<{ id: string }>; options: Options; today: string; maxPin: string }) {
  const router = useRouter();
  const [audience, setAudience] = useState<Audience>(options.company ? "EVERYONE" : "PROJECT");
  const [ack, setAck] = useState(false);
  return (
    <FormSheet
      title="New announcement"
      description="Everyone in the audience gets a notification and an email. Company-wide and project announcements are also posted in their channel."
      size="lg"
      trigger={
        <Button size="sm">
          <Megaphone /> New announcement
        </Button>
      }
      action={action}
      submitLabel="Send announcement"
      onSuccess={(d) => router.push(`/manage/announcements/${d.id}`)}
    >
      <F name="title" label="Title">
        <Input id="title" name="title" required maxLength={160} autoFocus placeholder="e.g. Office closed on 16 December" />
      </F>
      <F name="body" label="Message">
        <Textarea id="body" name="body" required rows={7} maxLength={8000} />
      </F>
      <div className="grid gap-4 sm:grid-cols-2">
        <F name="audience" label="Who it's for">
          <Select id="audience" name="audience" value={audience} onChange={(e) => setAudience(e.target.value as Audience)}>
            {options.company && <option value="EVERYONE">Everyone</option>}
            {options.company && options.departments.length > 0 && <option value="DEPARTMENT">A department</option>}
            {options.projects.length > 0 && <option value="PROJECT">A project&apos;s team</option>}
          </Select>
        </F>
        {audience === "DEPARTMENT" && (
          <F name="departmentId" label="Department">
            <Select id="departmentId" name="departmentId" required defaultValue="">
              <option value="" disabled>
                Choose
              </option>
              {options.departments.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name}
                </option>
              ))}
            </Select>
          </F>
        )}
        {audience === "PROJECT" && (
          <F name="projectId" label="Project">
            <Select id="projectId" name="projectId" required defaultValue="">
              <option value="" disabled>
                Choose
              </option>
              {options.projects.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.code} · {p.name}
                </option>
              ))}
            </Select>
          </F>
        )}
      </div>
      <F name="pinnedUntil" label="Keep on the home screen until" optional hint="Pinned announcements stay at the top of everyone's home screen">
        <Input id="pinnedUntil" name="pinnedUntil" type="date" min={today} max={maxPin} />
      </F>
      <label className="flex items-start justify-between gap-4 rounded-[12px] border border-separator px-4 py-3">
        <span>
          <span className="block text-body font-medium">Ask everyone to confirm</span>
          <span className="block text-subhead text-fg-2">People tap “Got it”. You see who hasn&apos;t yet. The email goes out even to people who turned announcement emails off.</span>
        </span>
        <Switch checked={ack} onCheckedChange={setAck} aria-label="Ask everyone to confirm" />
      </label>
      {ack && <input type="hidden" name="requireAck" value="on" />}
    </FormSheet>
  );
}

export function AckButton({ action, size = "sm" }: { action: () => Promise<ActionResult<null>>; size?: "sm" | "md" }) {
  return (
    <ActionButton size={size} action={action}>
      <Check /> Got it
    </ActionButton>
  );
}

/** Records that the person opened the announcement (once, after the page shows). */
export function MarkSeen({ action }: { action: () => Promise<ActionResult<null>> }) {
  const router = useRouter();
  useEffect(() => {
    action().then((r) => r.ok && router.refresh());
    // Run once per page view.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return null;
}
