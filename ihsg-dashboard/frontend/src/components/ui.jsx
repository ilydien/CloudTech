import { IkonInfo, IkonPeringatan, IkonSegarkan } from "./icons";

export function Kartu({ children, className = "" }) {
  return <section className={`kartu ${className}`}>{children}</section>;
}

export function KartuHeader({ judul, deskripsi, aksi, ikon: Ikon }) {
  return (
    <div className="kartu-header">
      <div className="flex min-w-0 items-start gap-3">
        {Ikon ? (
          <span className="mt-0.5 grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-400">
            <Ikon className="h-4 w-4" />
          </span>
        ) : null}
        <div className="min-w-0">
          <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">{judul}</h2>
          {deskripsi ? (
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">{deskripsi}</p>
          ) : null}
        </div>
      </div>
      {aksi ? <div className="flex shrink-0 items-center gap-2">{aksi}</div> : null}
    </div>
  );
}

export function Skeleton({ className = "" }) {
  return (
    <div
      className={`animate-pulse rounded-md bg-slate-200/80 dark:bg-slate-800 ${className}`}
      aria-hidden="true"
    />
  );
}

export function BarisSkeleton({ jumlah = 3, lebar = ["w-full", "w-11/12", "w-9/12"] }) {
  return (
    <div className="space-y-2.5">
      {Array.from({ length: jumlah }).map((_, indeks) => (
        <Skeleton key={indeks} className={`h-4 ${lebar[indeks % lebar.length]}`} />
      ))}
    </div>
  );
}

const NADA_BADGE = {
  netral: "bg-slate-100 text-slate-600 ring-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:ring-slate-700",
  info: "bg-brand-50 text-brand-700 ring-brand-200 dark:bg-brand-500/10 dark:text-brand-300 dark:ring-brand-500/30",
  sukses: "bg-emerald-50 text-emerald-700 ring-emerald-200 dark:bg-emerald-500/10 dark:text-emerald-300 dark:ring-emerald-500/30",
  peringatan: "bg-amber-50 text-amber-700 ring-amber-200 dark:bg-amber-500/10 dark:text-amber-300 dark:ring-amber-500/30",
  galat: "bg-rose-50 text-rose-700 ring-rose-200 dark:bg-rose-500/10 dark:text-rose-300 dark:ring-rose-500/30",
};

export function Badge({ children, tone = "netral", className = "" }) {
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold ring-1 ring-inset ${NADA_BADGE[tone] || NADA_BADGE.netral} ${className}`}
    >
      {children}
    </span>
  );
}

export function ErrorState({ error, onRetry, judul = "Gagal memuat data" }) {
  return (
    <div className="flex flex-col items-start gap-3 px-5 py-8" role="alert">
      <div className="flex items-start gap-3">
        <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-rose-50 text-rose-600 dark:bg-rose-500/10 dark:text-rose-400">
          <IkonPeringatan className="h-5 w-5" />
        </span>
        <div>
          <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">{judul}</p>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">
            {error?.message || "Terjadi kesalahan yang tidak diketahui."}
          </p>
          {error?.detail ? (
            <details className="mt-2 text-xs text-slate-500 dark:text-slate-400">
              <summary className="cursor-pointer select-none">Detail teknis</summary>
              <p className="mt-1 break-words rounded-lg bg-slate-100 px-3 py-2 font-mono text-[11px] dark:bg-slate-800">
                {error.detail}
              </p>
            </details>
          ) : null}
        </div>
      </div>
      {onRetry ? (
        <button type="button" onClick={onRetry} className="tombol ml-12">
          <IkonSegarkan className="h-4 w-4" />
          Coba lagi
        </button>
      ) : null}
    </div>
  );
}

export function EmptyState({
  judul = "Belum ada data",
  deskripsi = "Data akan muncul setelah pipeline menulis ke layer Gold.",
  ikon: Ikon = IkonInfo,
  aksi,
}) {
  return (
    <div className="flex flex-col items-center justify-center gap-3 px-5 py-10 text-center">
      <span className="grid h-11 w-11 place-items-center rounded-full bg-slate-100 text-slate-400 dark:bg-slate-800 dark:text-slate-500">
        <Ikon className="h-5 w-5" />
      </span>
      <div>
        <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">{judul}</p>
        <p className="mx-auto mt-1 max-w-sm text-xs text-slate-500 dark:text-slate-400">{deskripsi}</p>
      </div>
      {aksi}
    </div>
  );
}

export function PeringatanData({ peringatan, mode }) {
  if (!peringatan || peringatan.length === 0) return null;
  const tampil = peringatan.slice(0, 4);
  const sisa = peringatan.length - tampil.length;
  const labelMode = mode === "dummy" ? "sintetis" : mode;
  return (
    <div className="rounded-xl border border-amber-200 bg-amber-50/80 px-4 py-3 text-sm text-amber-900 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-200">
      <div className="flex gap-3">
        <IkonPeringatan className="mt-0.5 h-5 w-5 shrink-0 text-amber-600 dark:text-amber-400" />
        <div className="min-w-0">
          <p className="font-semibold">
            Catatan data{labelMode ? ` (${labelMode})` : ""}
          </p>
          <ul className="mt-1 list-disc space-y-0.5 pl-4 text-xs leading-relaxed">
            {tampil.map((teks, indeks) => (
              <li key={indeks}>{teks}</li>
            ))}
            {sisa > 0 ? <li>… dan {sisa} catatan lain.</li> : null}
          </ul>
        </div>
      </div>
    </div>
  );
}
