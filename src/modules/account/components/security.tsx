"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import QRCode from "qrcode";
import { KeyRound, LogOut, ShieldCheck, ShieldOff } from "lucide-react";
import { authClient } from "@/platform/auth/client";
import { Button } from "@/platform/ui/button";
import { Field, Input } from "@/platform/ui/input";
import { Dialog } from "@/platform/ui/sheet";
import { Badge } from "@/platform/ui/badge";
import { CopyButton } from "@/platform/ui/form";

type Result = { error?: { message?: string; status?: number } | null };

function failMessage(res: Result, fallback: string) {
  const m = res.error?.message ?? "";
  if (/password/i.test(m) && /invalid|incorrect/i.test(m)) return "That password isn't right. Enter the password you sign in with.";
  if (/invalid.*(code|otp|totp)/i.test(m)) return "That code didn't work. Codes change every 30 seconds; enter the one showing now.";
  return m ? `${fallback} ${m}` : fallback;
}

function Row({ icon, title, text, children }: { icon: React.ReactNode; title: React.ReactNode; text: React.ReactNode; children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-3 px-4 py-4 sm:flex-row sm:items-center">
      <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-press text-fg-2">{icon}</span>
      <div className="min-w-0 flex-1">
        <p className="text-body font-semibold">{title}</p>
        <p className="text-subhead text-fg-2">{text}</p>
      </div>
      <div className="flex shrink-0 flex-wrap gap-2">{children}</div>
    </div>
  );
}

/** Password, two-step sign-in and signed-in devices. Talks to Better Auth from the browser. */
export function SecurityPanel({ twoFactorEnabled, sessions }: { twoFactorEnabled: boolean; sessions: number }) {
  return (
    <div className="divide-y divide-separator overflow-hidden rounded-group border border-separator bg-surface">
      <Row icon={<KeyRound className="size-[18px]" />} title="Password" text="At least 10 characters. Changing it signs you out everywhere else.">
        <ChangePassword />
      </Row>
      <Row
        icon={twoFactorEnabled ? <ShieldCheck className="size-[18px]" /> : <ShieldOff className="size-[18px]" />}
        title={
          <span className="inline-flex items-center gap-2">
            Two-step sign-in {twoFactorEnabled ? <Badge tone="success">On</Badge> : <Badge tone="warning">Off</Badge>}
          </span>
        }
        text="After your password, BOS asks for a 6-digit code from an authenticator app such as Google Authenticator, Microsoft Authenticator or 1Password."
      >
        {twoFactorEnabled ? (
          <>
            <BackupCodes />
            <TurnOffTwoFactor />
          </>
        ) : (
          <TurnOnTwoFactor />
        )}
      </Row>
      <Row icon={<LogOut className="size-[18px]" />} title="Signed-in devices" text={`You're signed in on ${sessions} ${sessions === 1 ? "device or browser" : "devices or browsers"}, including this one.`}>
        <SignOutOthers disabled={sessions <= 1} />
      </Row>
    </div>
  );
}

function ChangePassword() {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  return (
    <Dialog
      open={open}
      onOpenChange={(o) => {
        setOpen(o);
        setError(null);
      }}
      title="Change password"
      description="You stay signed in here. Other devices and browsers are signed out."
      trigger={<Button size="sm" variant="secondary">Change password</Button>}
    >
      <form
        className="space-y-4"
        onSubmit={async (e) => {
          e.preventDefault();
          const fd = new FormData(e.currentTarget);
          const currentPassword = String(fd.get("current") ?? "");
          const newPassword = String(fd.get("next") ?? "");
          if (newPassword.length < 10) return setError("The new password needs at least 10 characters.");
          if (newPassword !== String(fd.get("confirm") ?? "")) return setError("The two new passwords don't match. Type the same password in both boxes.");
          if (newPassword === currentPassword) return setError("The new password is the same as the current one. Choose a different one.");
          setBusy(true);
          const res = await authClient.changePassword({ currentPassword, newPassword, revokeOtherSessions: true });
          setBusy(false);
          if (res.error) return setError(failMessage(res, "Your password wasn't changed."));
          toast.success("Password changed");
          setOpen(false);
        }}
      >
        {error && <p className="rounded-xl bg-danger-soft px-3 py-2 text-subhead text-danger">{error}</p>}
        <Field label="Current password" htmlFor="pw-current">
          <Input id="pw-current" name="current" type="password" autoComplete="current-password" required />
        </Field>
        <Field label="New password" htmlFor="pw-next" hint="At least 10 characters. A short sentence is easy to remember and hard to guess.">
          <Input id="pw-next" name="next" type="password" autoComplete="new-password" minLength={10} required />
        </Field>
        <Field label="New password again" htmlFor="pw-confirm">
          <Input id="pw-confirm" name="confirm" type="password" autoComplete="new-password" minLength={10} required />
        </Field>
        <div className="flex justify-end gap-2">
          <Button type="button" variant="ghost" onClick={() => setOpen(false)}>
            Cancel
          </Button>
          <Button type="submit" pending={busy}>
            Change password
          </Button>
        </div>
      </form>
    </Dialog>
  );
}

function CodeList({ codes }: { codes: string[] }) {
  return (
    <div className="space-y-2">
      <ul className="grid grid-cols-2 gap-1.5 rounded-xl bg-press p-3 font-mono text-subhead">
        {codes.map((c) => (
          <li key={c}>{c}</li>
        ))}
      </ul>
      <CopyButton value={codes.join("\n")} label="Copy codes" />
    </div>
  );
}

function TurnOnTwoFactor() {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [step, setStep] = useState<"password" | "scan" | "done">("password");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [setup, setSetup] = useState<{ qr: string; secret: string; codes: string[] } | null>(null);
  const reset = () => {
    setStep("password");
    setSetup(null);
    setError(null);
  };
  return (
    <Dialog
      open={open}
      onOpenChange={(o) => {
        setOpen(o);
        if (!o) {
          if (step === "done") router.refresh();
          reset();
        }
      }}
      title="Turn on two-step sign-in"
      description={step === "password" ? "Confirm it's you first." : step === "scan" ? "Scan the code with your authenticator app, then enter the 6-digit code it shows." : "Two-step sign-in is on."}
      trigger={<Button size="sm">Turn on</Button>}
    >
      {error && <p className="mb-4 rounded-xl bg-danger-soft px-3 py-2 text-subhead text-danger">{error}</p>}
      {step === "password" && (
        <form
          className="space-y-4"
          onSubmit={async (e) => {
            e.preventDefault();
            setBusy(true);
            setError(null);
            const res = await authClient.twoFactor.enable({ password: String(new FormData(e.currentTarget).get("password") ?? "") });
            if (res.error || !res.data || !("totpURI" in res.data)) {
              setBusy(false);
              return setError(failMessage(res, "Two-step sign-in couldn't be started."));
            }
            const qr = await QRCode.toDataURL(res.data.totpURI, { margin: 1, width: 220 });
            setSetup({ qr, secret: new URL(res.data.totpURI).searchParams.get("secret") ?? "", codes: res.data.backupCodes });
            setBusy(false);
            setStep("scan");
          }}
        >
          <Field label="Password" htmlFor="tf-password">
            <Input id="tf-password" name="password" type="password" autoComplete="current-password" required />
          </Field>
          <div className="flex justify-end">
            <Button type="submit" pending={busy}>
              Continue
            </Button>
          </div>
        </form>
      )}
      {step === "scan" && setup && (
        <form
          className="space-y-4"
          onSubmit={async (e) => {
            e.preventDefault();
            setBusy(true);
            setError(null);
            const code = String(new FormData(e.currentTarget).get("code") ?? "").replace(/\s/g, "");
            const res = await authClient.twoFactor.verifyTotp({ code });
            setBusy(false);
            if (res.error) return setError(failMessage(res, "That code didn't work."));
            setStep("done");
          }}
        >
          <div className="flex flex-col items-center gap-2 sm:flex-row sm:items-start sm:gap-4">
            <img src={setup.qr} alt="QR code for your authenticator app" width={180} height={180} className="rounded-xl bg-white p-2" />
            <div className="min-w-0 text-subhead text-fg-2">
              <p>Can&apos;t scan? Add an account in the app by hand with this key:</p>
              <p className="mt-1 break-all font-mono text-fg">{setup.secret}</p>
            </div>
          </div>
          <Field label="6-digit code" htmlFor="tf-code">
            <Input id="tf-code" name="code" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9 ]{6,7}" maxLength={7} required className="font-mono tracking-widest" />
          </Field>
          <div className="flex justify-end">
            <Button type="submit" pending={busy}>
              Turn on
            </Button>
          </div>
        </form>
      )}
      {step === "done" && setup && (
        <div className="space-y-4">
          <p className="text-body">
            Save these backup codes somewhere safe, such as a password manager. Each one signs you in once if you lose your phone. They aren&apos;t shown again.
          </p>
          <CodeList codes={setup.codes} />
          <div className="flex justify-end">
            <Button
              onClick={() => {
                setOpen(false);
                reset();
                router.refresh();
              }}
            >
              Done
            </Button>
          </div>
        </div>
      )}
    </Dialog>
  );
}

function PasswordDialog({
  trigger,
  title,
  description,
  submitLabel,
  danger,
  run,
}: {
  trigger: React.ReactNode;
  title: string;
  description: string;
  submitLabel: string;
  danger?: boolean;
  run: (password: string) => Promise<string | null | { codes: string[] }>;
}) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [codes, setCodes] = useState<string[] | null>(null);
  return (
    <Dialog
      open={open}
      onOpenChange={(o) => {
        setOpen(o);
        setError(null);
        setCodes(null);
      }}
      title={title}
      description={codes ? "Your old backup codes no longer work. Save these instead; they aren't shown again." : description}
      trigger={trigger}
    >
      {codes ? (
        <div className="space-y-4">
          <CodeList codes={codes} />
          <div className="flex justify-end">
            <Button onClick={() => setOpen(false)}>Done</Button>
          </div>
        </div>
      ) : (
        <form
          className="space-y-4"
          onSubmit={async (e) => {
            e.preventDefault();
            setBusy(true);
            setError(null);
            const out = await run(String(new FormData(e.currentTarget).get("password") ?? ""));
            setBusy(false);
            if (typeof out === "string") return setError(out);
            if (out && "codes" in out) return setCodes(out.codes);
            setOpen(false);
          }}
        >
          {error && <p className="rounded-xl bg-danger-soft px-3 py-2 text-subhead text-danger">{error}</p>}
          <Field label="Password" htmlFor={`pd-${submitLabel}`}>
            <Input id={`pd-${submitLabel}`} name="password" type="password" autoComplete="current-password" required />
          </Field>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="ghost" onClick={() => setOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" variant={danger ? "danger" : "primary"} pending={busy}>
              {submitLabel}
            </Button>
          </div>
        </form>
      )}
    </Dialog>
  );
}

function BackupCodes() {
  return (
    <PasswordDialog
      trigger={<Button size="sm" variant="secondary">New backup codes</Button>}
      title="New backup codes"
      description="Makes a fresh set of backup codes. The old ones stop working."
      submitLabel="Make new codes"
      run={async (password) => {
        const res = await authClient.twoFactor.generateBackupCodes({ password });
        if (res.error || !res.data) return failMessage(res, "New codes weren't made.");
        return { codes: res.data.backupCodes };
      }}
    />
  );
}

function TurnOffTwoFactor() {
  const router = useRouter();
  return (
    <PasswordDialog
      trigger={<Button size="sm" variant="ghost">Turn off</Button>}
      title="Turn off two-step sign-in?"
      description="Anyone with your password could then sign in as you. Keep it on unless you're moving to a new phone."
      submitLabel="Turn off"
      danger
      run={async (password) => {
        const res = await authClient.twoFactor.disable({ password });
        if (res.error) return failMessage(res, "Two-step sign-in is still on.");
        toast.success("Two-step sign-in is off");
        router.refresh();
        return null;
      }}
    />
  );
}

function SignOutOthers({ disabled }: { disabled: boolean }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  return (
    <Button
      size="sm"
      variant="secondary"
      disabled={disabled}
      pending={busy}
      onClick={async () => {
        setBusy(true);
        const res = await authClient.revokeOtherSessions();
        setBusy(false);
        if (res.error) return toast.error(failMessage(res, "Other devices weren't signed out."));
        toast.success("Signed out of other devices");
        router.refresh();
      }}
    >
      Sign out other devices
    </Button>
  );
}
