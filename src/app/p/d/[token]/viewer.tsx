"use client";
import { PdfPreview } from "@/modules/documents/components/pdf-preview";

export function PublicViewer({ url }: { url: string }) {
  return <PdfPreview url={url} className="py-2" />;
}
