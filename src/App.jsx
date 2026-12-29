import React, { Suspense, lazy, useEffect, useState } from "react";
import { MotionConfig } from "motion/react";
import { AppShell } from "./components/layout/AppShell";
import { ConfirmDialog, EmptyState, PageErrorBoundary, Skeleton } from "./components/common";
import { Card, Toast } from "./components/ui";
import { hasUnsettledTransaction, useSession } from "./hooks/useApp";
import { ForcedPasswordChange, Login, Unreachable } from "./pages/Login";
import { Prescriptions } from "./pages/Prescriptions";
import { homeFor, pagesFor } from "./routes";
import { IS_MOCK, signOut } from "./services";
import { refreshBus } from "./services/refreshBus";
import { startSession } from "./services/session";
import { dismissToast, notify, useToast } from "./utils/notify";
import { navigate, useRoute } from "./utils/router";

const page = (load, name) => Object.assign(lazy(() => load().then((module) => ({ default: module[name] }))), { preload: load });

/** Resep dimuat bersama aplikasi; halaman lain diunduh di belakang setelah masuk. */
const VIEWS = {
  resep: Prescriptions,
  kasir: page(() => import("./pages/Pos"), "Pos"),
  pasien: page(() => import("./pages/Patients"), "Patients"),
  obat: page(() => import("./pages/Medicines"), "Medicines"),
  pembelian: page(() => import("./pages/Purchases"), "Purchases"),
  histori: page(() => import("./pages/History"), "History"),
  ringkasan: page(() => import("./pages/Dashboard"), "Dashboard"),
  laporan: page(() => import("./pages/Reports"), "Reports"),
  pengaturan: page(() => import("./pages/Settings"), "Settings"),
};

/** "/" atau Ctrl+K memindahkan kursor ke pencarian halaman yang sedang dibuka. */
function useSearchShortcut() {
  useEffect(() => {
    function handleKeyDown(event) {
      const typing = event.target.closest?.("input, textarea, select, [contenteditable]");
      const wantsSearch = (event.key === "/" && !typing) || ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k");
      const input = document.querySelector("[data-page-search]");
      if (!wantsSearch || !input || document.querySelector('[role="dialog"]')) return;
      event.preventDefault();
      input.focus();
    }
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, []);
}

/** `import.meta.env.DEV` ditulis langsung supaya kode demo dibuang dari build production. */
async function resetDemo() {
  if (import.meta.env.DEV) {
    const { resetMock } = await import("./mocks/server");
    resetMock();
    refreshBus.emit();
    notify("Data demo kembali seperti awal.", "info");
  }
}

function Workspace() {
  const { user } = useSession();
  const route = useRoute();
  const [confirmingSignOut, setConfirmingSignOut] = useState(false);
  useSearchShortcut();

  // Tanpa ini, halaman yang belum pernah dibuka tidak bisa dibuka saat jaringan putus.
  useEffect(() => {
    for (const { id } of pagesFor(user)) VIEWS[id].preload?.().catch(() => undefined);
  }, [user]);

  const isAllowed = pagesFor(user).some((item) => item.id === route.page);
  useEffect(() => {
    if (!isAllowed) navigate(homeFor(user), { replace: true, from: route.params });
  }, [isAllowed, user, route]);
  if (!isAllowed) return null;

  const View = VIEWS[route.page];
  const isDetail = route.page === "resep" && route.params.length > 0 && route.params[0] !== "baru";
  return (
    <AppShell
      page={route.page}
      lockViewport={route.page === "resep"}
      hideMobileHeader={isDetail}
      onSignOut={() => (hasUnsettledTransaction() ? setConfirmingSignOut(true) : signOut())}
      onResetDemo={resetDemo}
    >
      <PageErrorBoundary key={route.page}>
        <Suspense fallback={<Skeleton rows={5} className="h-16 bg-white/75" />}>
          <View params={route.params} />
        </Suspense>
      </PageErrorBoundary>
      <ConfirmDialog
        open={confirmingSignOut}
        onClose={() => setConfirmingSignOut(false)}
        title="Ada transaksi yang belum pasti"
        confirmLabel="Tetap keluar"
        danger
        action={async () => {
          await signOut();
          return { ok: true };
        }}
      >
        Jawaban server untuk transaksi terakhir belum diterima. Kembali ke layar transaksi dan tekan “Coba lagi” supaya
        hasilnya jelas. Bila tetap keluar, periksa Histori sebelum memasukkan transaksi yang sama.
      </ConfirmDialog>
    </AppShell>
  );
}

function Screen() {
  const { status, user } = useSession();
  if (status === "starting") {
    return (
      <div className="min-h-dvh bg-[#F0F0F0] p-6">
        <Skeleton rows={4} className="h-16 bg-white/75" />
      </div>
    );
  }
  if (status === "unreachable") return <Unreachable />;
  if (status === "signed-out") return <Login />;
  if (user.must_change_password) return <ForcedPasswordChange />;
  if (user.permissions.length === 0) {
    return (
      <div className="min-h-dvh bg-[#F0F0F0] p-6 flex items-center justify-center">
        <Card>
          <EmptyState title="Akun ini belum punya hak akses">Minta admin mengatur role akun {user.username}.</EmptyState>
        </Card>
      </div>
    );
  }
  return <Workspace key={user.id} />;
}

export default function App() {
  const toast = useToast();
  useEffect(() => {
    if (import.meta.env.DEV && IS_MOCK) import("./mocks/server").then(({ startMockSession }) => startMockSession());
    else void startSession();
  }, []);

  return (
    <MotionConfig reducedMotion="user">
      <PageErrorBoundary>
        <Screen />
      </PageErrorBoundary>
      <Toast message={toast.message} tone={toast.tone} onClose={dismissToast} />
    </MotionConfig>
  );
}
