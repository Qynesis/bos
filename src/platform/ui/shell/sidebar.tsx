"use client";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useTheme } from "next-themes";
import { Suspense, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  Bell,
  BookUser,
  Briefcase,
  ChevronRight,
  ClipboardList,
  FileText,
  FolderKanban,
  Home,
  LogOut,
  Menu as MenuIcon,
  Megaphone,
  MessageCircle,
  FlaskConical,
  Monitor,
  Moon,
  NotebookPen,
  ReceiptText,
  Search,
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
import { Wordmark } from "../wordmark";
import { Menu, MenuContent, MenuItem, MenuLabel, MenuSeparator, MenuTrigger } from "../controls";
import { activeNav, PINNED, type BadgeKey, type NavModule, type NavSection } from "./nav";

const icons: Record<string, React.ComponentType<{ className?: string }>> = {
  home: Home,
  clients: BookUser,
  quotations: FileText,
  invoices: ReceiptText,
  projects: FolderKanban,
  research: FlaskConical,
  tickets: ClipboardList,
  reports: NotebookPen,
  messages: MessageCircle,
  announcements: Megaphone,
  notifications: Bell,
  finance: Wallet,
  people: Users,
  access: ShieldCheck,
  audit: ScrollText,
  settings: Settings,
};

type Counts = { messages: number; notifications: number; approvals: number; announcements: number };

/**
 * Badge counts. They are fetched in the browser only, so they stay hidden until hydration is over: the nav list
 * hydrates late (inside Suspense) and would otherwise render counts the server never had.
 */
function useCounts() {
  const hydrated = useSyncExternalStore(noopSubscribe, () => true, () => false);
  const q = useQuery<Counts>({
    queryKey: ["shell-counts"],
    queryFn: async () => {
      const r = await fetch("/api/me/counts", { cache: "no-store" });
      if (!r.ok) return { messages: 0, notifications: 0, approvals: 0, announcements: 0 };
      return r.json();
    },
    refetchInterval: () => (typeof document !== "undefined" && document.visibilityState === "visible" ? 15_000 : false),
  });
  return { data: hydrated ? q.data : undefined };
}

function Badge({ n, muted }: { n: number; muted?: boolean }) {
  if (n <= 0) return null;
  return (
    <span className={cn("num min-w-5 rounded-full px-1.5 text-center text-footnote font-bold leading-5", muted ? "bg-press text-fg-2" : "bg-accent text-white")}>
      {n > 99 ? "99+" : n}
    </span>
  );
}

function Soon() {
  return <span className="rounded-full bg-press px-1.5 text-[11px] font-medium leading-[18px] text-fg-3">Soon</span>;
}

function NavList({ sections, onNavigate, autoFocusFilter }: { sections: NavSection[]; onNavigate?: () => void; autoFocusFilter?: boolean }) {
  const pathname = usePathname();
  const router = useRouter();
  const search = useSearchParams();
  const { data: counts } = useCounts();
  const [query, setQuery] = useState("");
  const filterRef = useRef<HTMLInputElement>(null);
  const activeRef = useRef<HTMLLIElement>(null);
  const active = activeNav(sections, pathname, new URLSearchParams(search.toString()));
  // Keep the current module visible in a long list (e.g. Settings at the bottom on a short screen).
  useEffect(() => {
    activeRef.current?.scrollIntoView({ block: "nearest" });
  }, [active.module]);
  // One module open at a time (keeps the list short). Follows the current page until the person picks another.
  const [openKey, setOpenKey] = useState<string | null>(active.module);
  const [followed, setFollowed] = useState(active.module);
  if (followed !== active.module) {
    setFollowed(active.module);
    setOpenKey(active.module);
  }
  const list = sections.filter((x) => x.key !== PINNED);
  const count = (k?: BadgeKey) => (k ? (counts?.[k] ?? 0) : 0);

  // Ctrl/⌘ K jumps to the filter.
  useEffect(() => {
    if (autoFocusFilter === false) return;
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        filterRef.current?.focus();
        filterRef.current?.select();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [autoFocusFilter]);

  const q = query.trim().toLowerCase();
  const results = q
    ? sections.flatMap((s) =>
        s.items.flatMap((m) => {
          const own = m.label.toLowerCase().includes(q) ? [{ key: m.key, label: m.label, trail: s.label ?? "", href: m.href, soon: m.soon, fullLoad: false, icon: m.icon }] : [];
          const kids = (m.children ?? [])
            .filter((l) => l.label.toLowerCase().includes(q) || (m.label.toLowerCase().includes(q) && !own.length))
            .map((l) => ({ key: `${m.key}:${l.href}`, label: l.label, trail: m.label, href: l.href, soon: l.soon || m.soon, fullLoad: l.fullLoad, icon: m.icon }));
          return [...own, ...kids];
        }),
      )
    : [];

  return (
    <div className="flex flex-col gap-4">
      <div className="relative px-1">
        <Search className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-fg-3" aria-hidden />
        <input
          ref={filterRef}
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Escape") setQuery("");
            if (e.key === "Enter") {
              const first = results.find((r) => !r.soon);
              if (first) {
                setQuery("");
                onNavigate?.();
                if (first.fullLoad) window.location.assign(first.href);
                else router.push(first.href);
              }
            }
          }}
          placeholder="Jump to"
          aria-label="Jump to a page"
          className="h-9 w-full rounded-full bg-press pl-8 pr-12 text-subhead text-fg outline-none placeholder:text-fg-3 focus:bg-surface focus:ring-2 focus:ring-accent [&::-webkit-search-cancel-button]:hidden"
        />
        <kbd className="pointer-events-none absolute right-3.5 top-1/2 hidden -translate-y-1/2 rounded border border-line px-1 text-[11px] text-fg-3 md:block">Ctrl K</kbd>
      </div>

      {q ? (
        <ul className="flex flex-col gap-0.5" aria-label="Matching pages">
          {results.length === 0 && <li className="px-3 py-2 text-subhead text-fg-3">Nothing called “{query.trim()}”.</li>}
          {results.map((r) => {
            const Icon = icons[r.icon] ?? Briefcase;
            const body = (
              <>
                <Icon className="size-[18px] shrink-0 stroke-[1.8] text-fg-2" />
                <span className="min-w-0 flex-1">
                  <span className="block truncate">{r.label}</span>
                  {r.trail && <span className="block truncate text-footnote text-fg-3">{r.trail}</span>}
                </span>
                {r.soon && <Soon />}
              </>
            );
            const cls = "flex items-center gap-3 rounded-[12px] px-3 py-1.5 text-[15px]";
            return (
              <li key={r.key}>
                {r.soon ? (
                  <span className={cn(cls, "text-fg-3")} aria-disabled>
                    {body}
                  </span>
                ) : r.fullLoad ? (
                  <a href={r.href} className={cn(cls, "text-fg hover:bg-press")}>
                    {body}
                  </a>
                ) : (
                  <Link
                    href={r.href}
                    onClick={() => {
                      setQuery("");
                      onNavigate?.();
                    }}
                    className={cn(cls, "text-fg hover:bg-press")}
                  >
                    {body}
                  </Link>
                )}
              </li>
            );
          })}
        </ul>
      ) : (
        <nav aria-label="Main" className="flex flex-col gap-3 pb-6">
          {list.map((s) => (
            <div key={s.key}>
              {s.label && <p className="px-3 pb-1 text-footnote font-medium text-fg-3">{s.label}</p>}
              <ul className="flex flex-col gap-0.5">
                {s.items.map((m) => {
                  const Icon = icons[m.icon] ?? Briefcase;
                  const isActive = active.module === m.key;
                  // Planned modules don't expand: their views are listed in Jump to.
                  const kids = m.soon ? [] : (m.children ?? []);
                  const open = kids.length > 0 && openKey === m.key;
                  const row = cn(
                    "group flex h-9 min-w-0 flex-1 items-center gap-3 rounded-full pl-3 text-[15px] transition-colors",
                    kids.length ? "pr-1" : "pr-3",
                    m.soon ? "text-fg-3" : isActive ? "font-bold text-fg" : "text-fg hover:bg-press",
                  );
                  const label = (
                    <>
                      <Icon className={cn("size-[22px] shrink-0", isActive ? "stroke-[2.4]" : "stroke-[1.8]")} />
                      <span className="flex-1 truncate">{m.label}</span>
                      {m.soon ? <Soon /> : !open && <Badge n={count(m.badgeKey)} />}
                    </>
                  );
                  const toggleId = `nav-${m.key}`;
                  return (
                    <li key={m.key} ref={isActive ? activeRef : undefined}>
                      <div className="flex items-center">
                        {m.soon ? (
                          <span className={row} aria-disabled title="Coming soon">
                            {label}
                          </span>
                        ) : (
                          <Link
                            href={m.href}
                            onClick={() => {
                              if (kids.length) setOpenKey(m.key);
                              onNavigate?.();
                            }}
                            aria-current={isActive && !active.leaf ? "page" : undefined}
                            className={row}
                          >
                            {label}
                          </Link>
                        )}
                        {kids.length > 0 && (
                          <button
                            type="button"
                            onClick={() => setOpenKey(open ? null : m.key)}
                            aria-expanded={open}
                            aria-controls={toggleId}
                            aria-label={`${open ? "Hide" : "Show"} ${m.label} pages`}
                            className="ml-0.5 grid size-8 shrink-0 place-items-center rounded-full text-fg-3 hover:bg-press hover:text-fg"
                          >
                            <ChevronRight className={cn("size-4 transition-transform duration-150", open && "rotate-90")} />
                          </button>
                        )}
                      </div>
                      {open && (
                        <ul id={toggleId} className="relative mb-1 ml-[22px] mt-0.5 flex flex-col gap-px border-l border-separator pl-3">
                          {kids.map((l) => {
                            const on = active.leaf === l.href && active.module === m.key;
                            const cls = cn(
                              "flex h-[30px] items-center gap-2 rounded-full px-3 text-[14px] transition-colors",
                              l.soon ? "text-fg-3" : on ? "bg-press font-semibold text-fg" : "text-fg-2 hover:bg-press hover:text-fg",
                            );
                            const inner = (
                              <>
                                <span className="flex-1 truncate">{l.label}</span>
                                {l.soon ? <Soon /> : <Badge n={count(l.badgeKey)} />}
                              </>
                            );
                            return (
                              <li key={l.href}>
                                {l.soon ? (
                                  <span className={cls} aria-disabled title="Coming soon">
                                    {inner}
                                  </span>
                                ) : l.fullLoad ? (
                                  <a href={l.href} className={cls}>
                                    {inner}
                                  </a>
                                ) : (
                                  <Link href={l.href} onClick={onNavigate} aria-current={on ? "page" : undefined} className={cls}>
                                    {inner}
                                  </Link>
                                )}
                              </li>
                            );
                          })}
                        </ul>
                      )}
                    </li>
                  );
                })}
              </ul>
            </div>
          ))}
        </nav>
      )}
    </div>
  );
}

/** Items that stay under the scrolling list (Settings), above the profile menu. Their pages expand in place. */
function PinnedNav({ sections, onNavigate }: { sections: NavSection[]; onNavigate?: () => void }) {
  const pathname = usePathname();
  const items: NavModule[] = sections.find((x) => x.key === PINNED)?.items ?? [];
  const within = (m: NavModule) => [m.href, ...(m.paths ?? [])].some((h) => pathname === h || pathname.startsWith(`${h}/`));
  const [openKey, setOpenKey] = useState<string | null>(() => items.find(within)?.key ?? null);
  const [followed, setFollowed] = useState(pathname);
  if (followed !== pathname) {
    setFollowed(pathname);
    const hit = items.find(within);
    if (hit) setOpenKey(hit.key);
  }
  if (!items.length) return null;
  return (
    <ul className="flex flex-col gap-0.5 border-t border-separator pb-1 pt-2">
      {items.map((m) => {
        const Icon = icons[m.icon] ?? Briefcase;
        const kids = m.soon ? [] : (m.children ?? []);
        const on = within(m);
        const open = kids.length > 0 && openKey === m.key;
        const toggleId = `pinned-${m.key}`;
        const cls = cn(
          "flex h-9 min-w-0 flex-1 items-center gap-3 rounded-full pl-3 text-[15px] transition-colors",
          kids.length ? "pr-1" : "pr-3",
          m.soon ? "text-fg-3" : on ? "font-bold text-fg" : "text-fg hover:bg-press",
        );
        const body = (
          <>
            <Icon className={cn("size-[22px] shrink-0", on ? "stroke-[2.4]" : "stroke-[1.8]")} />
            <span className="flex-1 truncate">{m.label}</span>
            {m.soon && <Soon />}
          </>
        );
        return (
          <li key={m.key}>
            {open && (
              <ul id={toggleId} className="relative mb-0.5 ml-[22px] flex max-h-[40vh] flex-col gap-px overflow-y-auto border-l border-separator pl-3">
                {kids.map((l) => {
                  const here = pathname === l.href.split("?")[0];
                  return (
                    <li key={l.href}>
                      <Link
                        href={l.href}
                        onClick={onNavigate}
                        aria-current={here ? "page" : undefined}
                        className={cn("flex h-[30px] items-center rounded-full px-3 text-[14px] transition-colors", here ? "bg-press font-semibold text-fg" : "text-fg-2 hover:bg-press hover:text-fg")}
                      >
                        <span className="flex-1 truncate">{l.label}</span>
                      </Link>
                    </li>
                  );
                })}
              </ul>
            )}
            <div className="flex items-center">
              {m.soon ? (
                <span className={cls} aria-disabled title="Coming soon">
                  {body}
                </span>
              ) : (
                <Link
                  href={m.href}
                  onClick={() => {
                    if (kids.length) setOpenKey(m.key);
                    onNavigate?.();
                  }}
                  aria-current={on && !kids.some((l) => pathname === l.href.split("?")[0]) ? "page" : undefined}
                  className={cls}
                >
                  {body}
                </Link>
              )}
              {kids.length > 0 && (
                <button
                  type="button"
                  onClick={() => setOpenKey(open ? null : m.key)}
                  aria-expanded={open}
                  aria-controls={toggleId}
                  aria-label={`${open ? "Hide" : "Show"} ${m.label} pages`}
                  className="ml-0.5 grid size-8 shrink-0 place-items-center rounded-full text-fg-3 hover:bg-press hover:text-fg"
                >
                  <ChevronRight className={cn("size-4 transition-transform duration-150", open ? "rotate-90" : "-rotate-90")} />
                </button>
              )}
            </div>
          </li>
        );
      })}
    </ul>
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
    <Link href="/manage" aria-label="Qynesis home" className="flex h-12 items-center px-3">
      <Wordmark className="h-[18px]" />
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
 * A workspace page restored from the back-forward cache never asked the server, so it would show even while client
 * mode is on (Back pressed on the client screen). Hide it and load it again: the proxy sends a locked browser to the
 * lock screen. This doesn't trust the readable cookie, which can be deleted; the lock itself is on the server.
 */
function useClientModeRestoreGuard() {
  useEffect(() => {
    const onShow = (e: PageTransitionEvent) => {
      if (!e.persisted) return;
      document.body.style.visibility = "hidden";
      location.reload();
    };
    window.addEventListener("pageshow", onShow);
    return () => window.removeEventListener("pageshow", onShow);
  }, []);
}

/** Fades the list's bottom edge so it's clear there is more to scroll. */
const fade = "[mask-image:linear-gradient(to_bottom,black_calc(100%-28px),transparent)]";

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
        <div className={cn("mt-3 min-h-0 flex-1 overflow-y-auto scrollbar-thin", fade)}>
          <Suspense fallback={null}>
            <NavList sections={sections} />
          </Suspense>
        </div>
        <PinnedNav sections={sections} />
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
            <div className={cn("mt-3 min-h-0 flex-1 overflow-y-auto", fade)}>
              <Suspense fallback={null}>
                <NavList sections={sections} onNavigate={() => setOpen(false)} autoFocusFilter={false} />
              </Suspense>
            </div>
            <PinnedNav sections={sections} onNavigate={() => setOpen(false)} />
            <UserMenu user={user} canClientMode={canClientMode} />
          </div>
        </div>
      )}
      <main id="main">{children}</main>
    </div>
  );
}
