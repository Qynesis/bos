"use client";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useTheme } from "next-themes";
import { useEffect, useState, useSyncExternalStore } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  Bell,
  BookUser,
  Briefcase,
  ClipboardList,
  FileText,
  FolderKanban,
  Home,
  LogOut,
  Menu as MenuIcon,
  MessageCircle,
  Monitor,
  Moon,
  NotebookPen,
  ScrollText,
  Settings,
  ShieldCheck,
  Sun,
  Users,
  Wallet,
  X,
  Presentation,
} from "lucide-react";
import { authClient } from "@/platform/auth/client";
import { Avatar } from "../avatar";
import { cn } from "../cn";
import { Menu, MenuContent, MenuItem, MenuLabel, MenuSeparator, MenuTrigger } from "../controls";
import type { NavSection } from "./nav";

const icons: Record<string, React.ComponentType<{ className?: string }>> = {
  home: Home,
  clients: BookUser,
  projects: FolderKanban,
  tickets: ClipboardList,
  reports: NotebookPen,
  messages: MessageCircle,
  documents: FileText,
  finance: Wallet,
  people: Users,
  access: ShieldCheck,
  audit: ScrollText,
  settings: Settings,
};

type Counts = { messages: number; notifications: number; approvals: number };

function useCounts() {
  return useQuery<Counts>({
    queryKey: ["shell-counts"],
    queryFn: async () => {
      const r = await fetch("/api/me/counts", { cache: "no-store" });
      if (!r.ok) return { messages: 0, notifications: 0, approvals: 0 };
      return r.json();
    },
    refetchInterval: () => (typeof document !== "undefined" && document.visibilityState === "visible" ? 15_000 : false),
  });
}

function NavList({ sections, onNavigate }: { sections: NavSection[]; onNavigate?: () => void }) {
  const pathname = usePathname();
  const { data: counts } = useCounts();
  return (
    <nav className="flex flex-col gap-5">
      {sections.map((s, i) => (
        <div key={i}>
          {s.label && <p className="px-3 pb-1 text-footnote font-medium text-fg-3">{s.label}</p>}
          <ul className="flex flex-col gap-0.5">
            {s.items.map((item) => {
              const Icon = icons[item.icon] ?? Briefcase;
              const active = item.href === "/manage" ? pathname === "/manage" : pathname.startsWith(item.href);
              const badge = item.badgeKey ? (counts?.[item.badgeKey] ?? 0) : 0;
              return (
                <li key={item.href}>
                  <Link
                    href={item.href}
                    onClick={onNavigate}
                    aria-current={active ? "page" : undefined}
                    className={cn(
                      "group flex h-10 items-center gap-3 rounded-full px-3 text-[15px] transition-colors",
                      active ? "font-bold text-fg" : "text-fg hover:bg-press",
                    )}
                  >
                    <Icon className={cn("size-[22px] shrink-0", active ? "stroke-[2.4]" : "stroke-[1.8]")} />
                    <span className="flex-1 truncate">{item.label}</span>
                    {badge > 0 && (
                      <span className="num min-w-5 rounded-full bg-accent px-1.5 text-center text-footnote font-bold leading-5 text-white">
                        {badge > 99 ? "99+" : badge}
                      </span>
                    )}
                  </Link>
                </li>
              );
            })}
          </ul>
        </div>
      ))}
    </nav>
  );
}

const noopSubscribe = () => () => {};

function ThemeChoice() {
  const { theme, setTheme } = useTheme();
  // The theme is only known in the browser; render it unselected on the server.
  const mounted = useSyncExternalStore(
    noopSubscribe,
    () => true,
    () => false,
  );
  const opts = [
    { v: "light", icon: Sun, label: "White" },
    { v: "dark", icon: Moon, label: "Lights out" },
    { v: "system", icon: Monitor, label: "Automatic" },
  ];
  return (
    <div className="grid grid-cols-3 gap-1 p-1">
      {opts.map((o) => (
        <button
          key={o.v}
          type="button"
          onClick={() => setTheme(o.v)}
          className={cn(
            "flex flex-col items-center gap-1 rounded-[8px] py-2 text-footnote",
            mounted && theme === o.v ? "bg-accent-soft text-accent" : "text-fg-2 hover:bg-press",
          )}
        >
          <o.icon className="size-4" />
          {o.label}
        </button>
      ))}
    </div>
  );
}

function UserMenu({ user, canClientMode }: { user: { name: string; email: string; designation?: string | null }; canClientMode: boolean }) {
  const router = useRouter();
  return (
    <Menu>
      <MenuTrigger className="flex w-full items-center gap-3 rounded-full p-2 text-left hover:bg-press">
        <Avatar name={user.name} size={36} />
        <span className="min-w-0 flex-1">
          <span className="block truncate text-body font-semibold">{user.name}</span>
          <span className="block truncate text-subhead text-fg-2">{user.designation ?? user.email}</span>
        </span>
      </MenuTrigger>
      <MenuContent align="start" side="top" className="w-64">
        <MenuLabel>Appearance</MenuLabel>
        <ThemeChoice />
        <MenuSeparator />
        <MenuItem onSelect={() => router.push("/manage/account")}>
          <Settings /> Account and security
        </MenuItem>
        {canClientMode && (
          // Full page load: drops the in-memory router cache so Back can't show workspace pages to the client.
          // eslint-disable-next-line @next/next/no-location-assign-relative-destination
          <MenuItem onSelect={() => window.location.assign("/client/onboard")}>
            <Presentation /> Client mode
          </MenuItem>
        )}
        <MenuSeparator />
        <MenuItem
          destructive
          onSelect={async () => {
            await authClient.signOut();
            router.replace("/login");
          }}
        >
          <LogOut /> Sign out
        </MenuItem>
      </MenuContent>
    </Menu>
  );
}

function Brand() {
  return (
    <Link href="/manage" className="flex h-12 items-center gap-2.5 px-3">
      <svg viewBox="0 0 64 64" className="size-8" aria-hidden>
        <rect width="64" height="64" rx="15" className="fill-fg" />
        <circle cx="31" cy="31" r="14.5" fill="none" strokeWidth="7" className="stroke-bg" />
        <path d="M37 37l10.5 10.5" strokeWidth="7" strokeLinecap="round" className="stroke-bg" />
      </svg>
      <span className="text-headline font-bold tracking-tight">Qynesis</span>
    </Link>
  );
}

function NotificationsLink() {
  const { data } = useCounts();
  const n = data?.notifications ?? 0;
  return (
    <Link href="/manage/notifications" className="relative rounded-full p-2 text-fg hover:bg-press" aria-label={`Notifications${n ? `, ${n} unread` : ""}`}>
      <Bell className="size-[22px] stroke-[1.8]" />
      {n > 0 && <span className="absolute right-1.5 top-1.5 size-2.5 rounded-full bg-accent ring-2 ring-bg" />}
    </Link>
  );
}

/**
 * If this page comes back from the back-forward cache while client mode is on (Back pressed on the client screen),
 * replace it with the lock screen before anything is visible for long.
 */
function useClientModeRestoreGuard() {
  useEffect(() => {
    const onShow = (e: PageTransitionEvent) => {
      if (e.persisted && document.cookie.split("; ").some((c) => c === "bos_kiosk_ui=1")) {
        document.body.style.visibility = "hidden";
        location.replace(`/unlock?next=${encodeURIComponent(location.pathname + location.search)}`);
      }
    };
    window.addEventListener("pageshow", onShow);
    return () => window.removeEventListener("pageshow", onShow);
  }, []);
}

export function Shell({
  sections,
  user,
  canClientMode,
  children,
}: {
  sections: NavSection[];
  user: { name: string; email: string; designation?: string | null };
  canClientMode: boolean;
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  // The phone menu belongs to the page it was opened on: navigating closes it.
  const [openOn, setOpenOn] = useState<string | null>(null);
  const open = openOn === pathname;
  const setOpen = (o: boolean) => setOpenOn(o ? pathname : null);
  useClientModeRestoreGuard();

  return (
    <div className="min-h-dvh md:pl-[264px]">
      {/* Desktop sidebar */}
      <aside className="fixed inset-y-0 left-0 z-40 hidden w-[264px] flex-col border-r border-separator px-3 py-3 md:flex">
        <div className="flex items-center justify-between">
          <Brand />
          <NotificationsLink />
        </div>
        <div className="mt-4 min-h-0 flex-1 overflow-y-auto scrollbar-thin">
          <NavList sections={sections} />
        </div>
        <UserMenu user={user} canClientMode={canClientMode} />
      </aside>

      {/* Phone top bar */}
      <div className="material sticky top-0 z-40 flex h-12 items-center justify-between border-b border-separator px-2 md:hidden">
        <button type="button" onClick={() => setOpen(true)} className="rounded-full p-2 hover:bg-press" aria-label="Open menu">
          <MenuIcon className="size-6" />
        </button>
        <Brand />
        <NotificationsLink />
      </div>
      {open && (
        <div className="fixed inset-0 z-50 md:hidden">
          <button type="button" aria-label="Close menu" className="absolute inset-0 bg-[var(--overlay)]" onClick={() => setOpen(false)} />
          <div className="absolute inset-y-0 left-0 flex w-[280px] flex-col bg-bg px-3 py-3 shadow-float animate-in slide-in-from-left duration-200">
            <div className="flex items-center justify-between">
              <Brand />
              <button type="button" onClick={() => setOpen(false)} className="rounded-full p-2 hover:bg-press" aria-label="Close menu">
                <X className="size-5" />
              </button>
            </div>
            <div className="mt-4 min-h-0 flex-1 overflow-y-auto">
              <NavList sections={sections} onNavigate={() => setOpen(false)} />
            </div>
            <UserMenu user={user} canClientMode={canClientMode} />
          </div>
        </div>
      )}
      <main id="main">{children}</main>
    </div>
  );
}
