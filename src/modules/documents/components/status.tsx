import { Badge } from "@/platform/ui/badge";
import type { DocumentStatus } from "@/generated/prisma/browser";

export function DocStatusBadge({ status, payment }: { status: DocumentStatus; payment?: "unpaid" | "partial" | "paid" | null }) {
  if (status === "VOID") return <Badge tone="danger">Void</Badge>;
  if (status === "DRAFT") return <Badge>Draft</Badge>;
  if (status === "ACCEPTED") return <Badge tone="success">Accepted</Badge>;
  if (payment === "paid") return <Badge tone="success">Paid</Badge>;
  if (payment === "partial") return <Badge tone="accent">Part paid</Badge>;
  if (payment === "unpaid") return <Badge tone="warning">Unpaid</Badge>;
  return <Badge tone="accent">Issued</Badge>;
}
