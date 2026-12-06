export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex min-h-dvh flex-col items-center justify-center bg-grouped px-4 py-10">
      <div className="w-full max-w-[380px]">
        <svg viewBox="0 0 64 64" className="mx-auto mb-8 size-14" aria-hidden>
          <rect width="64" height="64" rx="15" className="fill-fg" />
          <circle cx="31" cy="31" r="14.5" fill="none" strokeWidth="7" className="stroke-bg" />
          <path d="M37 37l10.5 10.5" strokeWidth="7" strokeLinecap="round" className="stroke-bg" />
        </svg>
        {children}
      </div>
      <p className="mt-10 text-footnote text-fg-3">Qynesis Business Operating System</p>
    </div>
  );
}
