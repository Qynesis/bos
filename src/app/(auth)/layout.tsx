import { Wordmark } from "@/platform/ui/wordmark";

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex min-h-dvh flex-col items-center justify-center bg-grouped px-4 py-10">
      <div className="w-full max-w-[380px]">
        <div className="mb-10 flex justify-center">
          <Wordmark className="h-6" />
        </div>
        {children}
      </div>
      <p className="mt-10 text-footnote text-fg-3">Qynesis Business Operating System</p>
    </div>
  );
}
