import { formatAngka, formatTanggal } from "../lib/format";
import { IkonPelindung } from "./icons";
import { Badge, EmptyState, Kartu, KartuHeader, Skeleton } from "./ui";

export default function RegimeEval({ regime, loading }) {
  const akurasi = regime?.akurasi;
  const tone = akurasi == null ? "netral" : akurasi >= 70 ? "sukses" : akurasi >= 50 ? "peringatan" : "galat";
  const warna =
    tone === "sukses"
      ? "bg-emerald-500"
      : tone === "peringatan"
        ? "bg-amber-500"
        : "bg-rose-500";

  return (
    <Kartu className="flex h-full flex-col">
      <KartuHeader
        judul="Evaluasi Regime"
        deskripsi="Prediksi regime HIGH dibandingkan aktual"
        ikon={IkonPelindung}
        aksi={regime ? <Badge tone={tone}>{formatAngka(akurasi, 1)}% benar</Badge> : null}
      />

      {loading && !regime ? (
        <div className="space-y-3 p-5">
          <Skeleton className="h-8 w-28" />
          <Skeleton className="h-2 w-full" />
          <Skeleton className="h-24 w-full" />
        </div>
      ) : !regime ? (
        <EmptyState
          judul="Evaluasi regime tidak tersedia"
          deskripsi="Tabel regime_eval belum berisi prediksi regime yang bisa dievaluasi."
        />
      ) : (
        <div className="space-y-4 p-5">
          <div>
            <p className="text-3xl font-semibold tracking-tight text-slate-900 dark:text-white">
              {formatAngka(akurasi, 1)}
              <span className="ml-0.5 text-base font-medium text-slate-400">%</span>
            </p>
            <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
              {formatAngka(regime.benar, 0)} benar · {formatAngka(regime.salah, 0)} salah dari{" "}
              {formatAngka(regime.jumlah, 0)} hari
            </p>
            <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
              <div
                className={`h-full rounded-full ${warna}`}
                style={{ width: `${Math.max(0, Math.min(100, akurasi))}%` }}
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2 text-[11px]">
            <div className="rounded-lg bg-slate-50 px-3 py-2 dark:bg-slate-800/60">
              <p className="text-[10px] uppercase tracking-wide text-slate-400">Presisi</p>
              <p className="tabular font-semibold text-slate-700 dark:text-slate-200">
                {formatAngka(regime.presisi, 1)}%
              </p>
            </div>
            <div className="rounded-lg bg-slate-50 px-3 py-2 dark:bg-slate-800/60">
              <p className="text-[10px] uppercase tracking-wide text-slate-400">Recall</p>
              <p className="tabular font-semibold text-slate-700 dark:text-slate-200">
                {formatAngka(regime.recall, 1)}%
              </p>
            </div>
          </div>

          <div>
            <p className="label-kecil mb-1.5">Matriks konfusi</p>
            <table className="w-full border-collapse text-[11px]">
              <thead>
                <tr className="text-slate-400">
                  <th className="py-1 text-left font-medium"> </th>
                  <th className="py-1 text-right font-medium">Aktual HIGH</th>
                  <th className="py-1 text-right font-medium">Aktual normal</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                <tr>
                  <td className="py-1.5 text-slate-600 dark:text-slate-300">Pred HIGH</td>
                  <td className="tabular py-1.5 text-right font-semibold text-emerald-600 dark:text-emerald-400">
                    {regime.confusion.tp}
                  </td>
                  <td className="tabular py-1.5 text-right font-semibold text-rose-600 dark:text-rose-400">
                    {regime.confusion.fp}
                  </td>
                </tr>
                <tr>
                  <td className="py-1.5 text-slate-600 dark:text-slate-300">Pred normal</td>
                  <td className="tabular py-1.5 text-right font-semibold text-rose-600 dark:text-rose-400">
                    {regime.confusion.fn}
                  </td>
                  <td className="tabular py-1.5 text-right font-semibold text-emerald-600 dark:text-emerald-400">
                    {regime.confusion.tn}
                  </td>
                </tr>
              </tbody>
            </table>
          </div>

          {regime.periode ? (
            <p className="text-[10px] text-slate-400 dark:text-slate-500">
              Periode {formatTanggal(regime.periode.mulai)} – {formatTanggal(regime.periode.selesai)}
            </p>
          ) : null}
        </div>
      )}
    </Kartu>
  );
}
