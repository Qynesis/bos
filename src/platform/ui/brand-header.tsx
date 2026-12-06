/** Client-facing header: the Qynesis logo only. Used on client mode and public pages. */
export function BrandHeader({ right }: { right?: React.ReactNode }) {
  return (
    <header className="material sticky top-0 z-30 border-b border-separator">
      <div className="mx-auto flex h-16 max-w-3xl items-center justify-between px-5">
        <img src="/brand/qynesis-logo.png" alt="Qynesis" className="h-11 w-auto rounded-md dark:invert dark:mix-blend-screen" />
        {right}
      </div>
    </header>
  );
}
