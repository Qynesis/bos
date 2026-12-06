import { requireActor } from "@/platform/auth/actor";
import { db } from "@/platform/db";
import { Shell } from "@/platform/ui/shell/sidebar";
import { navFor } from "@/platform/ui/shell/nav";

export default async function ManageLayout({ children }: { children: React.ReactNode }) {
  const actor = await requireActor();
  const employee = actor.employeeId
    ? await db.employee.findUnique({ where: { id: actor.employeeId }, select: { designation: { select: { name: true } } } })
    : null;
  return (
    <Shell
      sections={navFor(actor)}
      user={{ name: actor.name, email: actor.email, designation: employee?.designation?.name }}
      canClientMode={actor.can("clients.create")}
    >
      {children}
    </Shell>
  );
}
