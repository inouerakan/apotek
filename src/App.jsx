import React, {
  Suspense,
  lazy,
  useCallback,
  useEffect,
  useRef,
  useState,
} from "react";
import { MotionConfig } from "motion/react";
import { AppShell } from "./components/layout/AppShell";
import { OperatorSettingsModal } from "./components/settings/OperatorSettingsModal";
import { Prescriptions } from "./pages/Prescriptions";
import { Toast } from "./components/ui";
import {
  APP_CONFIG,
  OPERATOR_STORAGE_KEY,
  getDashboardSummary,
  getMedicineTrend,
  resetStore,
} from "./services";

// Lazy-load secondary routes to keep initial memory & bundle size slim on Resep
const Patients = lazy(() =>
  import("./pages/Patients").then((m) => ({ default: m.Patients }))
);
const Medicines = lazy(() =>
  import("./pages/Medicines").then((m) => ({ default: m.Medicines }))
);
const History = lazy(() =>
  import("./pages/History").then((m) => ({ default: m.History }))
);
const Dashboard = lazy(() =>
  import("./pages/Dashboard").then((m) => ({ default: m.Dashboard }))
);

function RouteLoadingFallback() {
  return (
    <div className="space-y-5 animate-pulse" aria-busy="true" aria-label="Memuat halaman">
      <div className="h-9 w-48 rounded-full bg-white/75" />
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {[1, 2, 3, 4].map((i) => (
          <div key={i} className="h-14 rounded-2xl bg-white/60" />
        ))}
      </div>
      <div className="h-64 rounded-[24px] bg-white/75" />
    </div>
  );
}

function readInitialOperator() {
  try {
    const saved = window.localStorage.getItem(OPERATOR_STORAGE_KEY);
    if (saved && saved.trim()) return saved.trim();
  } catch {
    // Ignore storage errors
  }
  return "Apt. Rina";
}

export function App() {
  const [activeRoute, setActiveRoute] = useState("resep");
  const [operatorName, setOperatorName] = useState(readInitialOperator);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [mobileHeader, setMobileHeader] = useState(null);
  const [isSyncing, setIsSyncing] = useState(false);
  const [refreshSignal, setRefreshSignal] = useState(0);
  const [openCreateSignal, setOpenCreateSignal] = useState(0);
  const [preselectedPatient, setPreselectedPatient] = useState(null);
  const [jumpRxId, setJumpRxId] = useState(null);

  const [overviewRange, setOverviewRange] = useState("7d");
  const [summary, setSummary] = useState(null);
  const [medicineTrend, setMedicineTrend] = useState(null);
  const [toast, setToast] = useState({ message: "", tone: "success" });

  const searchRef = useRef(null);
  const toastTimerRef = useRef(null);
  const focusTimerRef = useRef(null);

  const scheduleSearchFocus = useCallback(() => {
    window.clearTimeout(focusTimerRef.current);
    focusTimerRef.current = window.setTimeout(() => {
      searchRef.current?.focus();
    }, 0);
  }, []);

  useEffect(() => {
    return () => {
      window.clearTimeout(toastTimerRef.current);
      window.clearTimeout(focusTimerRef.current);
    };
  }, []);

  const notify = useCallback((message, tone = "success") => {
    setToast({ message, tone });
    window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(
      () => setToast({ message: "", tone: "success" }),
      tone === "error" ? 4200 : 3000
    );
  }, []);

  const loadDashboard = useCallback(
    async ({ silent = true, range = overviewRange } = {}) => {
      setIsSyncing(true);
      const [dashRes, trendRes] = await Promise.all([
        getDashboardSummary({ range }),
        getMedicineTrend({ range, limit: 12 }),
      ]);
      setIsSyncing(false);

      if (dashRes.ok) {
        setSummary(dashRes.data);
        if (trendRes.ok) setMedicineTrend(trendRes.data);
        if (!silent) notify("Data terbaru berhasil disinkronkan.", "info");
      } else {
        notify(dashRes.error || "Gagal memuat ringkasan Overview.", "error");
      }
    },
    [overviewRange, notify]
  );

  useEffect(() => {
    loadDashboard({ silent: true, range: overviewRange });
  }, [loadDashboard, overviewRange, refreshSignal]);

  // Global shortcut: '/' or Ctrl+K focuses Prescription search
  useEffect(() => {
    function handleKeyDown(e) {
      const target = e.target;
      const isTyping =
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.isContentEditable);

      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setActiveRoute("resep");
        scheduleSearchFocus();
      } else if (e.key === "/" && !isTyping && !settingsOpen) {
        e.preventDefault();
        setActiveRoute("resep");
        scheduleSearchFocus();
      }
    }
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [settingsOpen, scheduleSearchFocus]);

  function handleSaveOperator(nextName) {
    setOperatorName(nextName);
    try {
      window.localStorage.setItem(OPERATOR_STORAGE_KEY, nextName);
    } catch {
      // Ignore storage errors
    }
    notify(`Petugas aktif diubah menjadi ${nextName}.`, "success");
  }

  function handleSync() {
    setRefreshSignal((s) => s + 1);
    loadDashboard({ silent: false });
  }

  function handleResetSimulation() {
    resetStore();
    setRefreshSignal((s) => s + 1);
    loadDashboard({ silent: true });
    notify("Data simulasi v2 berhasil dikembalikan ke seed awal.", "info");
  }

  function handleOpenNewPrescription() {
    setPreselectedPatient(null);
    setActiveRoute("resep");
    setOpenCreateSignal((s) => s + 1);
  }

  function handleCreatePrescriptionForPatient(patient) {
    if (!patient) {
      handleOpenNewPrescription();
      return;
    }
    setPreselectedPatient(patient);
    setActiveRoute("resep");
    setOpenCreateSignal((s) => s + 1);
  }

  function handleNavigate(route) {
    setActiveRoute(route);
    if (route !== "resep") setMobileHeader(null);
  }

  function handleJumpToPrescription(prescriptionId) {
    if (!prescriptionId) return;
    setJumpRxId(prescriptionId);
    setActiveRoute("resep");
  }

  return (
    <MotionConfig reducedMotion="user">
      <AppShell
        activeRoute={activeRoute}
        onNavigate={handleNavigate}
        operatorName={operatorName}
        dataDriver={APP_CONFIG.DATA_DRIVER}
        isSyncing={isSyncing}
        lockViewport={activeRoute === "resep"}
        mobileHeader={activeRoute === "resep" ? mobileHeader : null}
        onQuickSearch={() => {
          setActiveRoute("resep");
          scheduleSearchFocus();
        }}
        onQuickNew={handleOpenNewPrescription}
        onSync={handleSync}
        onOpenSettings={() => setSettingsOpen(true)}
        onResetDemo={handleResetSimulation}
      >
        {activeRoute === "resep" ? (
          <Prescriptions
            operatorName={operatorName}
            searchInputRef={searchRef}
            openCreateSignal={openCreateSignal}
            onConsumeCreateSignal={() => setOpenCreateSignal(0)}
            preselectedPatient={preselectedPatient}
            onConsumePreselectedPatient={() => setPreselectedPatient(null)}
            refreshSignal={refreshSignal}
            initialSelectedId={jumpRxId}
            onClearInitialSelected={() => setJumpRxId(null)}
            onMobileHeaderChange={setMobileHeader}
            onDataChange={() => loadDashboard({ silent: true })}
            onNotify={notify}
          />
        ) : (
          <Suspense fallback={<RouteLoadingFallback />}>
            {activeRoute === "pasien" ? (
              <Patients
                refreshSignal={refreshSignal}
                onCreatePrescriptionForPatient={handleCreatePrescriptionForPatient}
                onDataChange={() => loadDashboard({ silent: true })}
                onNotify={notify}
              />
            ) : activeRoute === "obat" ? (
              <Medicines
                refreshSignal={refreshSignal}
                onDataChange={() => loadDashboard({ silent: true })}
                onNotify={notify}
              />
            ) : activeRoute === "histori" ? (
              <History
                operatorName={operatorName}
                refreshSignal={refreshSignal}
                onOpenPrescription={handleJumpToPrescription}
                onDataChange={() => loadDashboard({ silent: true })}
                onNotify={notify}
              />
            ) : (
              <Dashboard
                summary={summary}
                medicineTrend={medicineTrend}
                range={overviewRange}
                onRangeChange={setOverviewRange}
                onNavigate={handleNavigate}
                onOpenPrescription={handleJumpToPrescription}
              />
            )}
          </Suspense>
        )}

        <OperatorSettingsModal
          open={settingsOpen}
          onClose={() => setSettingsOpen(false)}
          operatorName={operatorName}
          onSaveOperator={handleSaveOperator}
          onPharmacyProfileUpdated={() =>
            notify("Profil apotek berhasil disimpan.", "success")
          }
          onSync={handleSync}
          isSyncing={isSyncing}
          onResetSimulation={handleResetSimulation}
        />

        <Toast
          message={toast.message}
          tone={toast.tone}
          onClose={() => setToast({ message: "", tone: "success" })}
        />
      </AppShell>
    </MotionConfig>
  );
}

export default App;
