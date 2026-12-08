import { formatAngka, formatTanggalJam, formatUkuran } from "../lib/format";
import { IkonLapisan } from "./icons";
import { Badge, EmptyState, ErrorState, Kartu, KartuHeader, Skeleton } from "./ui";

const TONE = { ok: "sukses", kosong: "peringatan", dummy: "info", error: "galat" };
const LABEL = { ok: "Aktif", kosong: "Kosong", dummy: "Sintetis", error: "Gagal" };

const DESKRIPSI = {
  bronze: "Data mentah dari sumber pasar.",
  silver: "Data bersih hasil validasi.",
  gold: "Parquet siap analisis (dibaca dashboard).",
  mlartifacts: "Artefak model, metrik, dan metadata.",
};

export default function LayerStatus({ layers, loading, error, onRetry, mode }) {
  const daftar = layers || [];

  return (
    <Kartu>
      <KartuHeader
        judul="Status Layer Data"
        deskripsi="Jumlah blob, ukuran, dan waktu modifikasi terakhir dari Blob Storage"
        ikon={IkonLapisan}
        aksi={<Badge tone={mode === "azure" ? "info" : "netral"}>{mode === "azure" ? "azure" : mode === "dummy" ? "sintetis" : mode || "—"}</Badge>}
      />

      {loading && daftar.length === 0 ? (
        <div className="grid gap-3 p-5 sm:grid-cols-2 xl:grid-cols-4">
          {Array.from({ length: 4 }).map((_, indeks) => (
            <div key={indeks} className="rounded-xl border border-slate-100 p-4 dark:border-slate-800">
              <Skeleton className="h-3 w-16" />
              <Skeleton className="mt-4 h-7 w-24" />
              <Skeleton className="mt-2 h-3 w-28" />
              <Skeleton className="mt-1.5 h-3 w-24" />
            </div>
          ))}
        </div>
      ) : error ? (
        <ErrorState error={error} onRetry={onRetry} judul="Status layer gagal dibaca" />
      ) : daftar.length === 0 ? (
        <EmptyState
          judul="Layer belum terbaca"
          deskripsi="Container Bronze, Silver, Gold, dan mlartifacts akan tampil di sini setelah dapat diakses."
        />
      ) : (
        <div className="grid gap-3 p-5 sm:grid-cols-2 xl:grid-cols-4">
          {daftar.map((layer) => (
            <div
              key={layer.nama}
              className="flex flex-col rounded-xl border border-slate-100 bg-slate-50/60 p-4 dark:border-slate-800 dark:bg-slate-800/30"
            >
              <div className="flex items-center justify-between gap-2">
                <p className="text-xs font-semibold text-slate-800 dark:text-slate-100">{layer.label}</p>
                <Badge tone={TONE[layer.status] || "netral"}>{LABEL[layer.status] || layer.status}</Badge>
              </div>
              <p className="mt-2 text-[11px] text-slate-500 dark:text-slate-400">{DESKRIPSI[layer.nama]}</p>

              <p className="tabular mt-3 text-xl font-semibold text-slate-900 dark:text-white">
                {layer.jumlah_blob == null ? "—" : formatAngka(layer.jumlah_blob, 0)}
                <span className="ml-1 text-[11px] font-medium text-slate-400">blob</span>
              </p>

              <dl className="mt-2 space-y-1 text-[11px]">
                <div className="flex justify-between gap-2">
                  <dt className="text-slate-400">Ukuran</dt>
                  <dd className="tabular font-medium text-slate-600 dark:text-slate-300">
                    {formatUkuran(layer.total_ukuran)}
                  </dd>
                </div>
                <div className="flex justify-between gap-2">
                  <dt className="text-slate-400">Terakhir</dt>
                  <dd className="text-right font-medium text-slate-600 dark:text-slate-300">
                    {layer.terakhir_modifikasi ? formatTanggalJam(layer.terakhir_modifikasi) : "—"}
                  </dd>
                </div>
              </dl>

              {layer.pesan ? (
                <p className="mt-2 line-clamp-2 text-[10px] leading-relaxed text-amber-600 dark:text-amber-400">
                  {layer.pesan}
                </p>
              ) : null}
              {layer.terbatas ? (
                <p className="mt-1 text-[10px] text-amber-600 dark:text-amber-400">
                  Hitungan dibatasi; jumlah sebenarnya bisa lebih besar.
                </p>
              ) : null}
            </div>
          ))}
        </div>
      )}
    </Kartu>
  );
}
