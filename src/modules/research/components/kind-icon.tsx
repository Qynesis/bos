import { Clapperboard, FileText, Film, FolderOpen, ImageIcon, Link2, MessageSquareText, Sigma, SquarePlay } from "lucide-react";
import type { EntryKind } from "../schema";

const icons: Record<EntryKind, React.ComponentType<{ className?: string }>> = {
  DOCUMENT: FileText,
  PICTURE: ImageIcon,
  VIDEO: Film,
  YOUTUBE: SquarePlay,
  REEL: Clapperboard,
  DRIVE: FolderOpen,
  LINK: Link2,
  REMARK: MessageSquareText,
  MATH: Sigma,
};

export function KindIcon({ kind, className }: { kind: EntryKind; className?: string }) {
  const Icon = icons[kind];
  return <Icon className={className} aria-hidden />;
}
