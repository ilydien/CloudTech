import { arahAngka, formatAngka, formatPersen, formatPoin, formatTanggal } from "../lib/format";
import { IkonGrafik } from "./icons";
import { Badge, EmptyState, ErrorState, Kartu, KartuHeader, Skeleton } from "./ui";

function Delta({ nilai }) {
  if (nilai == null) return <span className="text-slate-400">—</span>;
  const arah = arahAngka(nilai);
  return (
    <span
      className={`tabular font-semibold ${
        arah === "naik"
          ? "text-emerald-600 dark:text-emerald-400"
          : arah === "turun"
            ? "text-rose-600 dark:text-rose-400"
            : "text-slate-500 dark:text-slate-400"
      }`}
    >
      {formatPersen(nilai)}
    </span>
  );
}

export default function ForecastTable({ titik, hargaTerakhir, info, loading, error, onRetry }) {
  const baris = (titik || [])
    .filter((item) => item.masa_depan && item.prediksi != null)
    .sort((a, b) => String(a.tanggal).localeCompare(String(b.tanggal)));

  const probHigh =
    info?.prob_high != null ? `${formatAngka(Number(info.prob_high) * 100, 1)}%` : null;
  const ringkasInfo = [
    ["Model", info?.model_forecast ? String(info.model_forecast).toUpperCase() : null],
    ["Regime", info?.regime || null],
    ["Prob. high", probHigh],
    ["Horizon", info?.horizon_forecast ? `${info.horizon_forecast} hari` : null],
  ].filter(([, nilai]) => nilai);

  return (
    <Kartu className="flex h-full flex-col">
      <KartuHeader
        judul="Proyeksi Harga"
        deskripsi="Median dan rentang ketidakpastian"
        ikon={IkonGrafik}
        aksi={<Badge tone="info">{baris.length ? `${baris.length} hari` : "—"}</Badge>}
      />

      {loading && baris.length === 0 ? (
        <div className="space-y-2.5 p-5">
          {Array.from({ length: 5 }).map((_, indeks) => (
            <Skeleton key={indeks} className="h-5 w-full" />
          ))}
        </div>
      ) : error ? (
        <ErrorState error={error} onRetry={onRetry} judul="Proyeksi gagal dimuat" />
      ) : baris.length === 0 ? (
        <EmptyState
          judul="Proyeksi belum tersedia"
          deskripsi="Tabel predictions belum berisi tanggal setelah harga aktual terakhir."
        />
      ) : (
        <div className="flex flex-1 flex-col">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[380px] border-collapse text-sm">
              <thead>
                <tr className="border-b border-slate-100 bg-slate-50/70 text-left dark:border-slate-800 dark:bg-slate-800/40">
                  {["Tanggal", "Median", "Rentang", "Δ%"].map((judul, indeks) => (
                    <th
                      key={judul}
                      className={`px-3 py-2 text-[10px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 ${
                        indeks === 0 ? "" : "text-right"
                      }`}
                    >
                      {judul}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {baris.map((item) => {
                  const delta =
                    hargaTerakhir && item.prediksi != null
                      ? ((item.prediksi - hargaTerakhir) / hargaTerakhir) * 100
                      : null;
                  return (
                    <tr
                      key={item.tanggal}
                      className="transition-colors hover:bg-slate-50 dark:hover:bg-slate-800/40"
                    >
                      <td className="whitespace-nowrap px-3 py-2 font-medium text-slate-700 dark:text-slate-200">
                        {formatTanggal(item.tanggal)}
                      </td>
                      <td className="tabular px-3 py-2 text-right font-semibold text-slate-800 dark:text-slate-100">
                        {formatPoin(item.prediksi)}
                      </td>
                      <td className="tabular whitespace-nowrap px-3 py-2 text-right text-[11px] text-slate-500 dark:text-slate-400">
                        {item.bawah != null && item.atas != null
                          ? `${formatPoin(item.bawah)} – ${formatPoin(item.atas)}`
                          : "—"}
                      </td>
                      <td className="px-3 py-2 text-right">
                        <Delta nilai={delta} />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <div className="mt-auto">
            {ringkasInfo.length > 0 ? (
              <div className="grid grid-cols-2 gap-x-4 gap-y-2 border-t border-slate-100 px-4 py-3 dark:border-slate-800">
                {ringkasInfo.map(([label, nilai]) => (
                  <div key={label}>
                    <p className="text-[10px] uppercase tracking-wide text-slate-400">{label}</p>
                    <p className="text-[11px] font-semibold text-slate-700 dark:text-slate-200">
                      {nilai}
                    </p>
                  </div>
                ))}
              </div>
            ) : null}
            <p className="border-t border-slate-100 px-4 py-3 text-[10px] leading-relaxed text-slate-400 dark:border-slate-800 dark:text-slate-500">
              Rentang dihitung dari volatilitas model, bukan target pasti. Δ% dibandingkan dengan
              harga penutupan terakhir.
            </p>
          </div>
        </div>
      )}
    </Kartu>
  );
}
