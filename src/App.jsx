import React, { useCallback, useEffect, useState } from "react";
import {
  Search,
  Pill,
  Users,
  ReceiptText,
  AlertTriangle,
  RotateCcw,
} from "lucide-react";
import { AppShell } from "./components/layout/AppShell";
import { Dashboard } from "./pages/Dashboard";
import { Medicines } from "./pages/Medicines";
import { Patients } from "./pages/Patients";
import { Prescriptions } from "./pages/Prescriptions";
import { History } from "./pages/History";
import { ConsultationModal } from "./components/prescriptions/ConsultationModal";
import { RedemptionModal } from "./components/prescriptions/RedemptionModal";
import {
  Button,
  Drawer,
  Modal,
  PillInput,
  StatusBadge,
  CopyTag,
  TactileListCard,
  TactileListItem,
  Toast,
} from "./components/ui";
import {
  getDashboardSummary,
  getMedicines,
  getPatients,
  getPrescriptions,
  getRedemptions,
  resetStore,
} from "./services";
import { formatDateShort, formatRupiah } from "./utils/format";

export function App() {
  const [activeRoute, setActiveRoute] = useState("dashboard");
  const [period, setPeriod] = useState("7D");
  const [summary, setSummary] = useState(null);

  // Quick rail overlays (stay inside Dashboard Stage 1 scope without building other pages)
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [searchResults, setSearchResults] = useState({
    medicines: [],
    patients: [],
    redemptions: [],
  });
  const [lowStockOpen, setLowStockOpen] = useState(false);
  const [resetOpen, setResetOpen] = useState(false);
  const [globalConsultOpen, setGlobalConsultOpen] = useState(false);
  const [globalRedeemOpen, setGlobalRedeemOpen] = useState(false);
  const [activeRxList, setActiveRxList] = useState([]);
  const [refreshKey, setRefreshKey] = useState(0);
  const [toast, setToast] = useState({ message: "", tone: "success" });

  const notify = useCallback((message, tone = "success") => {
    setToast({ message, tone });
    window.clearTimeout(notify._timer);
    notify._timer = window.setTimeout(
      () => setToast({ message: "", tone: "success" }),
      tone === "error" ? 4200 : 3000
    );
  }, []);

  const loadDashboard = useCallback(
    async (selectedPeriod) => {
      const res = await getDashboardSummary({ period: selectedPeriod });
      if (res.ok) {
        setSummary(res.data);
      } else {
        notify(res.error || "Gagal memuat ringkasan Dashboard.", "error");
      }
    },
    [notify]
  );

  useEffect(() => {
    loadDashboard(period);
  }, [period, loadDashboard]);

  // Global keyboard shortcut Ctrl+K / Cmd+K for quick search
  useEffect(() => {
    function handleKeyDown(e) {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setSearchOpen(true);
      }
    }
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, []);

  // Run quick search through service layer
  useEffect(() => {
    if (!searchOpen) return;
    let cancelled = false;
    async function runSearch() {
      const [mRes, pRes, rRes] = await Promise.all([
        getMedicines({ search: searchQuery }),
        getPatients({ search: searchQuery }),
        getRedemptions({ search: searchQuery }),
      ]);
      if (cancelled) return;
      setSearchResults({
        medicines: mRes.ok ? mRes.data.slice(0, 4) : [],
        patients: pRes.ok ? pRes.data.slice(0, 4) : [],
        redemptions: rRes.ok ? rRes.data.slice(0, 4) : [],
      });
    }
    runSearch();
    return () => {
      cancelled = true;
    };
  }, [searchOpen, searchQuery]);

  function handleResetDemo() {
    resetStore();
    setResetOpen(false);
    setRefreshKey((k) => k + 1);
    loadDashboard(period);
    notify("Data demo berhasil dikembalikan ke kondisi awal.", "info");
  }

  async function openGlobalRedeem() {
    const res = await getPrescriptions({ status: "ACTIVE" });
    if (res.ok) {
      setActiveRxList(res.data);
      setGlobalRedeemOpen(true);
    } else {
      notify(res.error || "Gagal memuat daftar resep aktif.", "error");
    }
  }

  function handleGlobalActionSuccess(msg) {
    loadDashboard(period);
    setRefreshKey((k) => k + 1);
    notify(msg, "success");
  }

  return (
    <AppShell
      activeRoute={activeRoute}
      onNavigate={setActiveRoute}
      lowStockCount={summary?.kpis?.lowStockCount || 0}
      onQuickSearch={() => setSearchOpen(true)}
      onOpenLowStock={() => setLowStockOpen(true)}
      onQuickRedeem={openGlobalRedeem}
      onQuickPatient={() => setGlobalConsultOpen(true)}
      onResetDemo={() => setResetOpen(true)}
    >
      {activeRoute === "dashboard" ? (
        <Dashboard
          summary={summary}
          period={period}
          onPeriodChange={setPeriod}
          onNavigate={setActiveRoute}
        />
      ) : activeRoute === "obat" ? (
        <Medicines
          key={refreshKey}
          onDataChange={() => loadDashboard(period)}
          onNotify={notify}
        />
      ) : activeRoute === "pasien" ? (
        <Patients
          key={refreshKey}
          onDataChange={() => loadDashboard(period)}
          onNotify={notify}
        />
      ) : activeRoute === "resep" ? (
        <Prescriptions
          key={refreshKey}
          onDataChange={() => loadDashboard(period)}
          onNotify={notify}
        />
      ) : (
        <History key={refreshKey} onNotify={notify} />
      )}

      {/* Quick Global Search Modal (Ctrl+K) */}
      <Modal
        open={searchOpen}
        onClose={() => setSearchOpen(false)}
        title="Pencarian Cepat"
        subtitle="Cari obat, kode pasien (L001), atau nomor copy resep (C1-L001)"
        maxWidth="max-w-xl"
      >
        <div className="space-y-5">
          <PillInput
            leftIcon={Search}
            autoFocus
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Ketik nama pasien, obat, atau kode C1-L001..."
          />

          <div className="space-y-4">
            {searchResults.patients.length > 0 && (
              <div>
                <div className="text-[11.5px] font-medium text-[#8E8E93] uppercase tracking-wider mb-2 px-1">
                  Pasien
                </div>
                <TactileListCard>
                  {searchResults.patients.map((p) => (
                    <TactileListItem
                      key={p.id}
                      icon={Users}
                      title={`${p.name}`}
                      subtitle={`${p.patient_code} · ${p.phone}`}
                      right={
                        <StatusBadge tone={p.has_remaining_quota ? "warning" : "success"}>
                          {p.has_remaining_quota ? "Ada Sisa Kuota" : "Selesai"}
                        </StatusBadge>
                      }
                      onClick={() => {
                        setSearchOpen(false);
                        setActiveRoute("pasien");
                      }}
                    />
                  ))}
                </TactileListCard>
              </div>
            )}

            {searchResults.medicines.length > 0 && (
              <div>
                <div className="text-[11.5px] font-medium text-[#8E8E93] uppercase tracking-wider mb-2 px-1">
                  Obat &amp; Stok
                </div>
                <TactileListCard>
                  {searchResults.medicines.map((m) => (
                    <TactileListItem
                      key={m.id}
                      icon={Pill}
                      title={`${m.name} ${m.strength}`}
                      subtitle={`${m.code} · Grup ${m.generic_group}`}
                      right={
                        <span className="font-mono text-xs font-medium text-[#141416] tabular-nums">
                          {m.stock} {m.unit}
                        </span>
                      }
                      onClick={() => {
                        setSearchOpen(false);
                        setActiveRoute("obat");
                      }}
                    />
                  ))}
                </TactileListCard>
              </div>
            )}

            {searchResults.redemptions.length > 0 && (
              <div>
                <div className="text-[11.5px] font-medium text-[#8E8E93] uppercase tracking-wider mb-2 px-1">
                  Transaksi Terakhir
                </div>
                <TactileListCard>
                  {searchResults.redemptions.map((r) => (
                    <TactileListItem
                      key={r.id}
                      icon={ReceiptText}
                      title={r.patient_name}
                      subtitle={`${formatDateShort(r.redeemed_at)} · ${formatRupiah(
                        r.total_payment
                      )}`}
                      right={<CopyTag label={r.visit_label} />}
                      onClick={() => {
                        setSearchOpen(false);
                        setActiveRoute("histori");
                      }}
                    />
                  ))}
                </TactileListCard>
              </div>
            )}

            {searchResults.patients.length === 0 &&
              searchResults.medicines.length === 0 &&
              searchResults.redemptions.length === 0 && (
                <div className="text-center py-8 text-sm text-[#8E8E93]">
                  Tidak ada hasil cocok untuk &ldquo;{searchQuery}&rdquo;
                </div>
              )}
          </div>
        </div>
      </Modal>

      {/* Low Stock Notification Drawer */}
      <Drawer
        open={lowStockOpen}
        onClose={() => setLowStockOpen(false)}
        title="Peringatan Stok Menipis"
        subtitle="Daftar obat di bawah atau sama dengan batas stok minimum"
        footer={
          <>
            <Button variant="secondary" onClick={() => setLowStockOpen(false)}>
              Tutup
            </Button>
            <Button
              variant="primary"
              onClick={() => {
                setLowStockOpen(false);
                setActiveRoute("obat");
              }}
            >
              Ke Halaman Obat
            </Button>
          </>
        }
      >
        {(summary?.lowStockMedicines || []).length === 0 ? (
          <div className="text-center py-12 text-sm text-[#8E8E93]">
            Seluruh stok obat saat ini berada di atas batas minimum.
          </div>
        ) : (
          <TactileListCard>
            {summary.lowStockMedicines.map((med) => {
              const isEmpty = med.stock <= 0;
              return (
                <TactileListItem
                  key={med.id}
                  icon={AlertTriangle}
                  iconClassName={
                    isEmpty
                      ? "bg-[#FEECEC] text-[#B91C1C]"
                      : "bg-[#FFF3EB] text-[#A85010]"
                  }
                  title={`${med.name} ${med.strength}`}
                  subtitle={`${med.code} · Min. ${med.min_stock} ${med.unit} · ${med.generic_group}`}
                  onClick={() => {
                    setLowStockOpen(false);
                    setActiveRoute("obat");
                  }}
                  right={
                    <div className="text-right">
                      <div className="font-mono text-sm font-semibold text-[#141416] tabular-nums">
                        {med.stock} {med.unit}
                      </div>
                      <StatusBadge tone={isEmpty ? "danger" : "warning"} className="mt-1">
                        {isEmpty ? "Habis" : "Menipis"}
                      </StatusBadge>
                    </div>
                  }
                />
              );
            })}
          </TactileListCard>
        )}
      </Drawer>

      {/* Reset Demo Data Modal */}
      <Modal
        open={resetOpen}
        onClose={() => setResetOpen(false)}
        title="Reset Data Demo"
        subtitle="Kembalikan data mock di localStorage ke seed data awal"
        maxWidth="max-w-md"
        footer={
          <>
            <Button variant="secondary" onClick={() => setResetOpen(false)}>
              Batal
            </Button>
            <Button variant="primary" onClick={handleResetDemo}>
              <RotateCcw className="w-4 h-4" strokeWidth={1.75} />
              Reset Data
            </Button>
          </>
        }
      >
        <p className="text-sm text-[#5C5C60] leading-relaxed">
          Seluruh perubahan sementara di browser akan dikembalikan ke data fiktif awal
          (<span className="font-mono text-[#141416]">12</span> obat,{" "}
          <span className="font-mono text-[#141416]">8</span> pasien,{" "}
          <span className="font-mono text-[#141416]">8</span> resep, dan{" "}
          <span className="font-mono text-[#141416]">19</span> riwayat penebusan).
        </p>
      </Modal>

      {/* Global Quick Modals triggered from Left Floating Rail */}
      <ConsultationModal
        open={globalConsultOpen}
        onClose={() => setGlobalConsultOpen(false)}
        onSuccess={handleGlobalActionSuccess}
      />

      <RedemptionModal
        open={globalRedeemOpen}
        onClose={() => setGlobalRedeemOpen(false)}
        availablePrescriptions={activeRxList}
        onSuccess={handleGlobalActionSuccess}
      />

      <Toast
        message={toast.message}
        tone={toast.tone}
        onClose={() => setToast({ message: "", tone: "success" })}
      />
    </AppShell>
  );
}

export default App;
