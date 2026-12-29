import React from "react";
import { CircleAlert, RefreshCw, WifiOff } from "lucide-react";
import { Button, Card } from "../ui";
import { cn } from "../../utils/format";

/** Tempat sementara selama data pertama dimuat. */
export function Skeleton({ rows = 4, className = "h-14" }) {
  return (
    <div className="space-y-3 animate-pulse" role="status" aria-label="Memuat data">
      {Array.from({ length: rows }, (_, index) => (
        <div key={index} className={cn("rounded-[18px] bg-[#E9E9E9]", className)} />
      ))}
    </div>
  );
}

export function EmptyState({ icon: Icon, title, children, action }) {
  return (
    <div className="py-12 px-6 flex flex-col items-center justify-center text-center gap-2.5">
      {Icon && (
        <div className="w-12 h-12 rounded-full bg-[#F1F1F1] text-[#5C5C60] flex items-center justify-center">
          <Icon className="w-5 h-5" strokeWidth={1.6} aria-hidden="true" />
        </div>
      )}
      <div className="text-[15px] font-medium text-[#141416]">{title}</div>
      {children && <p className="text-[12.5px] text-[#5C5C60] max-w-sm leading-relaxed">{children}</p>}
      {action && <div className="flex flex-wrap items-center justify-center gap-2 mt-1">{action}</div>}
    </div>
  );
}

/** Satu halaman yang gagal tidak boleh mengosongkan aplikasi: menu dan transaksi yang belum pasti harus tetap ada. */
export class PageErrorBoundary extends React.Component {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <Card role="alert">
        <EmptyState
          icon={CircleAlert}
          title="Halaman ini gagal ditampilkan"
          action={<Button onClick={() => window.location.reload()}>Muat ulang aplikasi</Button>}
        >
          Periksa sambungan internet lalu muat ulang. Data yang sudah tersimpan di server tidak berubah.
        </EmptyState>
      </Card>
    );
  }
}

export function ErrorState({ error, onRetry }) {
  const offline = error.code === "NETWORK_ERROR";
  return (
    <div role="alert" className="py-12 px-6 flex flex-col items-center justify-center text-center gap-2.5">
      <div className="w-12 h-12 rounded-full bg-[#FEECEC] text-[#B91C1C] flex items-center justify-center">
        {offline ? (
          <WifiOff className="w-5 h-5" strokeWidth={1.6} aria-hidden="true" />
        ) : (
          <CircleAlert className="w-5 h-5" strokeWidth={1.6} aria-hidden="true" />
        )}
      </div>
      <p className="text-[13.5px] text-[#141416] max-w-sm leading-relaxed">{error.error}</p>
      {onRetry && (
        <Button variant="soft" size="sm" onClick={onRetry}>
          <RefreshCw className="w-3.5 h-3.5" strokeWidth={2} aria-hidden="true" />
          Muat ulang
        </Button>
      )}
    </div>
  );
}

/**
 * Menampilkan hasil useQuery: kerangka saat pemuatan pertama, galat bila belum ada data, dan isi bila ada.
 * Data lama tetap terlihat selama pemuatan ulang.
 */
export function QueryView({ query, skeleton = <Skeleton />, isEmpty = false, empty = null, className = "space-y-4", children }) {
  if (query.data === null) {
    if (query.error) return <ErrorState error={query.error} onRetry={query.reload} />;
    return query.loading ? skeleton : null;
  }
  return (
    <div aria-busy={query.loading || undefined} className={className}>
      {query.error && <Notice tone="danger">{query.error.error}</Notice>}
      {isEmpty ? empty : children(query.data)}
    </div>
  );
}

const NOTICE_TONES = {
  danger: "bg-[#FEECEC] border-[#B91C1C]/20 text-[#B91C1C]",
  warning: "bg-[#FFF3EB] border-[#E07028]/25 text-[#A85010]",
  success: "bg-[#EAF7EE] border-[#166534]/15 text-[#166534]",
  muted: "bg-[#F9F9F9] border-[#E3E3E3] text-[#5C5C60]",
};

/** Kotak pesan di dalam halaman atau formulir. */
export function Notice({ tone = "muted", icon: Icon, title, className = "", children }) {
  return (
    <div
      role={tone === "danger" ? "alert" : undefined}
      className={cn("rounded-[16px] border px-4 py-3 flex items-start gap-2.5 text-[13px] leading-relaxed", NOTICE_TONES[tone], className)}
    >
      {Icon && <Icon className="w-4 h-4 shrink-0 mt-0.5" strokeWidth={2} aria-hidden="true" />}
      <div className="min-w-0 flex-1">
        {title && <div className="font-semibold leading-snug">{title}</div>}
        {children}
      </div>
    </div>
  );
}

/** Galat formulir. Pesan per isian sudah tampil di isiannya, jadi di sini cukup penunjuk. */
export function FormError({ error }) {
  if (!error) return null;
  const hasFieldMessages = Object.keys(error.details?.fields ?? {}).length > 0;
  return (
    <Notice tone="danger" icon={CircleAlert}>
      {error.error}
      {hasFieldMessages && " Periksa isian yang ditandai merah."}
    </Notice>
  );
}
