import React, { useEffect, useState } from "react";
import { Eye, EyeOff, LockKeyhole, UserRound, WifiOff } from "lucide-react";
import logoImg from "../assets/images/logo.jpg";
import { FormError, Notice } from "../components/common";
import { Button, Card, PillInput } from "../components/ui";
import { UatServer } from "../components/UatServer";
import { useConnection, useForm, useSession } from "../hooks/useApp";
import { changePassword, signIn, signOut } from "../services";
import { connection } from "../services/connection";

function AuthLayout({ title, subtitle, children }) {
  return (
    <main className="min-h-dvh bg-[#F0F0F0] flex items-center justify-center px-4 py-8">
      <div className="w-full max-w-[400px] space-y-6">
        <div className="flex items-center gap-3">
          <img
            src={logoImg}
            alt=""
            width="48"
            height="48"
            className="w-12 h-12 rounded-full object-contain bg-white shadow-[0_1px_2px_rgba(0,0,0,0.06)]"
          />
          <div>
            <div className="text-[19px] font-semibold tracking-[-0.02em] text-[#141416] leading-tight">Mandala Medika</div>
            <div className="text-[13px] text-[#5C5C60]">Resep, kasir, dan stok apotek</div>
          </div>
        </div>
        <Card className="space-y-5">
          <div>
            <h1 className="text-[20px] font-semibold tracking-[-0.02em] text-[#141416]">{title}</h1>
            {subtitle && <p className="text-[13px] text-[#5C5C60] mt-1 leading-relaxed">{subtitle}</p>}
          </div>
          {children}
        </Card>
        {/* Ditulis langsung supaya kode UAT dibuang dari build production. */}
        {import.meta.env.MODE === "uat" && <UatServer />}
      </div>
    </main>
  );
}

/** Isian kata sandi dengan tombol lihat, supaya salah ketik mudah ditemukan. */
function PasswordInput({ label, ...props }) {
  const [visible, setVisible] = useState(false);
  const Icon = visible ? EyeOff : Eye;
  return (
    <PillInput
      label={label}
      leftIcon={LockKeyhole}
      type={visible ? "text" : "password"}
      required
      maxLength={128}
      rightSlot={
        <button
          type="button"
          onClick={() => setVisible((current) => !current)}
          aria-label={visible ? "Sembunyikan kata sandi" : "Lihat kata sandi"}
          className="tap-clean w-9 h-9 rounded-full flex items-center justify-center hover:bg-black/5"
        >
          <Icon className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
        </button>
      }
      {...props}
    />
  );
}

export function OfflineNotice() {
  return (
    <Notice tone="warning" icon={WifiOff} title="Server tidak terjangkau">
      Periksa koneksi internet perangkat ini. Aplikasi mencoba menyambung lagi secara otomatis.
      <Button variant="ghost" size="sm" className="mt-1 -ml-3 text-[#A85010]" onClick={connection.probeNow}>
        Coba sekarang
      </Button>
    </Notice>
  );
}

export function Unreachable() {
  return (
    <AuthLayout title="Menyambungkan ke server">
      <OfflineNotice />
    </AuthLayout>
  );
}

export function Login() {
  const { notice } = useSession();
  const { online } = useConnection();
  const form = useForm({ username: "", password: "" });
  const [waitSeconds, setWaitSeconds] = useState(0);

  useEffect(() => {
    if (waitSeconds <= 0) return undefined;
    const timer = setTimeout(() => setWaitSeconds(waitSeconds - 1), 1_000);
    return () => clearTimeout(timer);
  }, [waitSeconds]);

  async function handleSubmit(event) {
    event.preventDefault();
    const result = await form.submit(({ username, password }) => signIn({ username: username.trim(), password }));
    if (result && !result.ok) {
      form.set("password", "");
      form.setError(result);
      if (result.code === "RATE_LIMITED") setWaitSeconds(Number(result.details?.retryAfterSeconds ?? result.retryAfter ?? 60));
    }
  }

  return (
    <AuthLayout title="Masuk" subtitle="Gunakan akun yang diberikan admin apotek.">
      <form onSubmit={handleSubmit} className="space-y-4">
        {!online && <OfflineNotice />}
        {notice && !form.error && <Notice tone="warning">{notice}</Notice>}
        <FormError error={form.error} />
        <PillInput
          label="Username"
          leftIcon={UserRound}
          autoComplete="username"
          autoCapitalize="none"
          spellCheck="false"
          required
          autoFocus
          {...form.field("username")}
        />
        <PasswordInput label="Kata sandi" autoComplete="current-password" {...form.field("password")} />
        <Button type="submit" size="lg" className="w-full" loading={form.pending} disabled={waitSeconds > 0}>
          {waitSeconds > 0 ? `Tunggu ${waitSeconds} detik` : "Masuk"}
        </Button>
      </form>
      <p className="text-[12.5px] text-[#5C5C60] leading-relaxed">
        Lupa kata sandi? Minta admin membuat kata sandi sementara dari menu Pengaturan.
      </p>
    </AuthLayout>
  );
}

/** Dipakai layar wajib ganti kata sandi dan tab Akun di Pengaturan. */
export function ChangePasswordForm({ onDone, submitLabel = "Simpan kata sandi" }) {
  const form = useForm({ currentPassword: "", newPassword: "", repeat: "" });
  const mismatch = form.values.repeat !== "" && form.values.repeat !== form.values.newPassword;

  async function handleSubmit(event) {
    event.preventDefault();
    if (mismatch) return;
    const result = await form.submit(changePassword);
    if (!result?.ok) return;
    form.setValues({ currentPassword: "", newPassword: "", repeat: "" });
    onDone?.();
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      <FormError error={form.error} />
      <PasswordInput label="Kata sandi sekarang" autoComplete="current-password" {...form.field("currentPassword")} />
      <PasswordInput
        label="Kata sandi baru"
        autoComplete="new-password"
        minLength={10}
        helper="Paling sedikit 10 karakter."
        {...form.field("newPassword")}
      />
      <PasswordInput
        label="Ulangi kata sandi baru"
        autoComplete="new-password"
        {...form.field("repeat")}
        error={mismatch ? "Belum sama dengan kata sandi baru." : undefined}
      />
      <Button type="submit" write loading={form.pending} disabled={mismatch}>
        {submitLabel}
      </Button>
    </form>
  );
}

export function ForcedPasswordChange() {
  return (
    <AuthLayout
      title="Buat kata sandi baru"
      subtitle="Kata sandi sementara hanya untuk masuk pertama kali. Ganti sekarang untuk melanjutkan."
    >
      <ChangePasswordForm submitLabel="Simpan dan lanjutkan" />
      <Button variant="ghost" size="sm" className="-ml-3" onClick={signOut}>
        Keluar
      </Button>
    </AuthLayout>
  );
}
