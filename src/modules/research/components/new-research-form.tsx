"use client";
import { useRouter } from "next/navigation";
import { Button } from "@/platform/ui/button";
import { ActionForm, F, type FormAction } from "@/platform/ui/form";
import { Panel } from "@/platform/ui/group";
import { Input, Select, Textarea } from "@/platform/ui/input";
import { PeoplePicker, type Person } from "@/platform/ui/people-picker";

export function NewResearchForm({ action, people, me }: { action: FormAction<{ id: string }>; people: Person[] | null; me: string | null }) {
  const router = useRouter();
  return (
    <ActionForm action={action} onSuccess={(d) => router.push(`/manage/research/${d.id}`)} className="grid items-start gap-8 xl:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
      <Panel title="Research">
        <F name="name" label="Name">
          <Input id="name" name="name" required maxLength={160} placeholder="e.g. Voice ordering for Qynpos" />
        </F>
        <F name="summary" label="What do you want to find out?" optional hint="The questions to answer before deciding. It opens the final report.">
          <Textarea id="summary" name="summary" rows={7} placeholder={"- Do shop owners want it?\n- What would it cost to run?\n- Who already does it, and how well?"} />
        </F>
        <div className="grid gap-4 sm:grid-cols-2">
          <F name="startOn" label="Start" optional>
            <Input id="startOn" name="startOn" type="date" />
          </F>
          <F name="internalDeliveryOn" label="Finish by" optional>
            <Input id="internalDeliveryOn" name="internalDeliveryOn" type="date" />
          </F>
        </div>
        <F name="driveUrl" label="Drive folder" optional hint="A shared folder for this research">
          <Input id="driveUrl" name="driveUrl" inputMode="url" placeholder="https://drive.google.com/…" />
        </F>
        <F name="code" label="Short code" optional hint="Shown on its tasks, e.g. VOICE-4. Leave empty for the next project number.">
          <Input id="code" name="code" maxLength={12} autoComplete="off" className="uppercase placeholder:normal-case" placeholder="e.g. VOICE" />
        </F>
      </Panel>
      {people && (
        <Panel title="Members">
          <F name="leadEmployeeId" label="Lead" optional hint="Manages the members and finishes the research">
            <Select id="leadEmployeeId" name="leadEmployeeId" defaultValue={me ?? ""}>
              <option value="">Decide later</option>
              {people.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </Select>
          </F>
          <F name="memberIds" label="Members" optional hint="They can post findings and comment. Add or remove people later on the Team tab.">
            <PeoplePicker people={people} name="memberIds" />
          </F>
        </Panel>
      )}
      <div className="flex justify-end gap-2 xl:col-span-2">
        <Button type="button" variant="secondary" onClick={() => router.back()}>
          Cancel
        </Button>
        <Button type="submit">Create research</Button>
      </div>
    </ActionForm>
  );
}
