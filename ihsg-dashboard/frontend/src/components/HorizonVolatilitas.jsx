import { formatAngka, formatTanggal } from "../lib/format";
import { IkonGrafik } from "./icons";
import { Badge, EmptyState, ErrorState, Kartu, KartuHeader, Skeleton } from "./ui";

export default function HorizonVolatilitas({ data, loading, error, onRetry }) {
  const baris = data?.horizons || [];
  const model = data?.model ? String(data.model).toUpperCase() : "model";

  return (
    <Kartu className="flex h-full flex-col">
      <KartuHeader
        judul="Horizon Volatilitas"
        deskripsi={`Varians, sigma tahunan, dan metrik ${model}`}
        ikon={IkonGrafik}
        aksi={<Badge tone="info">{baris.length ? `H1–H${baris.length}` : "—"}</Badge>}
      />

      {loading && baris.length === 0 ? (
        <div className="space-y-2.5 p-5">
          {Array.from({ length: 7 }).map((_, indeks) => (
            <Skeleton key={indeks} className="h-5 w-full" />
          ))}
        </div>
      ) : error ? (
        <ErrorState error={error} onRetry={onRetry} judul="Horizon volatilitas gagal dimuat" />
      ) : baris.length === 0 ? (
        <EmptyState
          judul="Horizon belum tersedia"
          deskripsi="Tabel predictions belum berisi forecast_variance_pct2 per horizon_step."
        />
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[620px] border-collapse text-sm">
            <thead>
              <tr className="border-b border-slate-100 bg-slate-50/70 text-left dark:border-slate-800 dark:bg-slate-800/40">
                {["Horizon", "Tanggal", "Varians", "σ tahunan", "QLIKE val", "QLIKE test", "RMSE test"].map(
                  (judul, indeks) => (
                    <th
                      key={judul}
                      className={`px-4 py-2.5 text-[10px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 ${
                        indeks <= 1 ? "" : "text-right"
                      }`}
                    >
                      {judul}
                    </th>
                  )
                )}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {baris.map((item) => (
                <tr
                  key={item.horizon}
                  className="transition-colors hover:bg-slate-50 dark:hover:bg-slate-800/40"
                >
                  <td className="px-4 py-2.5 font-semibold text-slate-700 dark:text-slate-200">
                    H{item.horizon}
                  </td>
                  <td className="whitespace-nowrap px-4 py-2.5 text-slate-600 dark:text-slate-300">
                    {formatTanggal(item.tanggal)}
                  </td>
                  <td className="tabular px-4 py-2.5 text-right text-slate-700 dark:text-slate-200">
                    {formatAngka(item.varians, 4)}
                    <span className="ml-1 text-[10px] text-slate-400">%²</span>
                  </td>
                  <td className="tabular px-4 py-2.5 text-right text-slate-700 dark:text-slate-200">
                    {formatAngka(item.sigma_tahunan, 2)}
                    <span className="ml-1 text-[10px] text-slate-400">%</span>
                  </td>
                  <td className="tabular px-4 py-2.5 text-right text-slate-600 dark:text-slate-300">
                    {formatAngka(item.qlike_val, 4)}
                  </td>
                  <td className="tabular px-4 py-2.5 text-right text-slate-600 dark:text-slate-300">
                    {formatAngka(item.qlike_test, 4)}
                  </td>
                  <td className="tabular px-4 py-2.5 text-right text-slate-600 dark:text-slate-300">
                    {formatAngka(item.rmse_vol_test, 4)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="border-t border-slate-100 px-4 py-3 text-[10px] leading-relaxed text-slate-400 dark:border-slate-800 dark:text-slate-500">
            Varians dalam %² harian: sigma harian (%) adalah akar varians, sigma tahunan memakai
            {` √252`}. QLIKE dan RMSE diambil dari tabel metrics Gold untuk model terpilih.
          </p>
        </div>
      )}
    </Kartu>
  );
}
