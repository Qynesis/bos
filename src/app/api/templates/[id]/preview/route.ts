import { NextResponse } from "next/server";
import { getActor } from "@/platform/auth/actor";
import { db } from "@/platform/db";
import { todayISO } from "@/platform/lib/dates";
import { parseModel } from "@/modules/documents/model";
import { contactLine } from "@/modules/documents/templates";
import { renderWorking } from "@/modules/documents/service";
import { fileResponse } from "@/modules/documents/http";

export const dynamic = "force-dynamic";

/** A template as a new document would start: today's company details and logo, sample client and project names. */
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const actor = await getActor();
  if (!actor) return new NextResponse("Sign in first.", { status: 401 });
  if (!actor.can("documents.template.manage") && !actor.canAnywhere("documents.quote.create") && !actor.canAnywhere("documents.invoice.create")) {
    return new NextResponse("Not allowed", { status: 403 });
  }
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) return new NextResponse("Not found", { status: 404 });
  const [tpl, company] = await Promise.all([db.docTemplate.findUnique({ where: { id } }), db.companySettings.findUnique({ where: { id: 1 } })]);
  if (!tpl || !company) return new NextResponse("Not found", { status: 404 });
  const m = parseModel(tpl.model);
  m.header.companyName = company.name;
  m.header.lines = [contactLine(company)].filter(Boolean);
  if (company.logoAssetId) m.header.logo.assetId = company.logoAssetId;
  m.date = todayISO();
  m.currency = company.defaultCurrency || m.currency;
  m.clientName = m.clientName || "Client name";
  m.projectName = m.projectName || "Project name";
  const { bytes } = await renderWorking({ kind: tpl.kind, number: null, revision: 0 }, m, "pdf");
  const safe = tpl.name.replace(/[^A-Za-z0-9 _-]+/g, "").trim().replace(/\s+/g, "_") || "Template";
  return fileResponse(bytes, `Template_${safe}.pdf`, "pdf", true);
}
