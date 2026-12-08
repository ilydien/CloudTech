import { Bar, BarChart, CartesianGrid, Cell, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { formatAngka, formatTanggal } from "../lib/format";
import { usePalet } from "../lib/theme";
import { IkonKotak } from "./icons";
import { Badge, EmptyState, ErrorState, Kartu, KartuHeader, Skeleton } from "./ui";

function TooltipKandidat({ active, payload }) {
  if (!active || !payload || payload.length === 0) return null;
  const item = payload[0]?.payload;
  if (!item) return null;
  return (
    <div className="rounded-xl border border-slate-200 bg-white/95 px-3.5 py-2.5 text-xs shadow-xl backdrop-blur dark:border-slate-700 dark:bg-slate-900/95">
      <p className="font-semibold text-slate-800 dark:text-slate-100">
        {String(item.model).toUpperCase()}
      </p>
      <p className="mt-1 flex justify-between gap-6">
        <span className="text-slate-500 dark:text-slate-400">QLIKE test</span>
        <span className="tabular font-semibold">{formatAngka(item.test_qlike, 4)}</span>
      </p>
      <p className="mt-0.5 flex justify-between gap-6">
        <span className="text-slate-500 dark:text-slate-400">QLIKE val</span>
        <span className="tabular font-semibold">{formatAngka(item.val_qlike, 4)}</span>
      </p>
    </div>
  );
}

export default function KandidatModel({ candidates, loading, error, onRetry, asOf }) {
  const palet = usePalet();
  const data = candidates || [];
  const terpilih = data.find((item) => item.selected);
  const terbaikTest = [...data]
    .filter((item) => item.test_qlike != null)
    .sort((a, b) => a.test_qlike - b.test_qlike)[0];

  return (
    <Kartu>
      <KartuHeader
        judul="Perbandingan Kandidat Model"
        deskripsi={asOf ? `Evaluasi pada as_of ${formatTanggal(asOf)}` : "Evaluasi kandidat model"}
        ikon={IkonKotak}
        aksi={
          terpilih ? <Badge tone="sukses">{String(terpilih.model).toUpperCase()} dipilih</Badge> : null
        }
      />

      {loading && data.length === 0 ? (
        <div className="grid gap-4 p-5 lg:grid-cols-2">
          <Skeleton className="h-[220px] w-full rounded-xl" />
          <Skeleton className="h-[220px] w-full rounded-xl" />
        </div>
      ) : error ? (
        <ErrorState error={error} onRetry={onRetry} judul="Kandidat model gagal dimuat" />
      ) : data.length === 0 ? (
        <EmptyState
          judul="Kandidat belum tersedia"
          deskripsi="Tabel candidates belum berisi perbandingan model."
        />
      ) : (
        <div className="grid gap-5 p-5 lg:grid-cols-2">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[360px] border-collapse text-sm">
              <thead>
                <tr className="border-b border-slate-100 text-left dark:border-slate-800">
                  {["Model", "QLIKE val", "QLIKE test", "Varians H1"].map((judul, indeks) => (
                    <th
                      key={judul}
                      className={`py-2 text-[10px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 ${
                        indeks === 0 ? "" : "text-right"
                      }`}
                    >
                      {judul}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {data.map((item) => (
                  <tr
                    key={item.model}
                    className={
                      item.selected
                        ? "bg-brand-50/70 dark:bg-brand-500/10"
                        : "hover:bg-slate-50 dark:hover:bg-slate-800/40"
                    }
                  >
                    <td className="py-2 font-medium text-slate-700 dark:text-slate-200">
                      <span className="inline-flex items-center gap-2">
                        {String(item.model).toUpperCase()}
                        {item.selected ? <Badge tone="sukses">dipilih</Badge> : null}
                      </span>
                    </td>
                    <td className="tabular py-2 text-right text-slate-600 dark:text-slate-300">
                      {formatAngka(item.val_qlike, 4)}
                    </td>
                    <td className="tabular py-2 text-right text-slate-600 dark:text-slate-300">
                      {formatAngka(item.test_qlike, 4)}
                    </td>
                    <td className="tabular py-2 text-right text-slate-500 dark:text-slate-400">
                      {formatAngka(item.h1_var, 4)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div>
            <p className="label-kecil mb-2">QLIKE test (lebih kecil lebih baik)</p>
            <div className="h-[190px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={data} margin={{ top: 4, right: 8, left: 0, bottom: 0 }}>
                  <CartesianGrid stroke={palet.grid} strokeDasharray="3 3" vertical={false} />
                  <XAxis
                    dataKey="model"
                    tick={{ fill: palet.teks, fontSize: 10 }}
                    tickLine={false}
                    axisLine={{ stroke: palet.grid }}
                    tickFormatter={(nilai) => String(nilai).toUpperCase()}
                  />
                  <YAxis
                    tick={{ fill: palet.teks, fontSize: 10 }}
                    tickLine={false}
                    axisLine={false}
                    width={38}
                    tickFormatter={(nilai) => formatAngka(nilai, 2)}
                  />
                  <Tooltip content={<TooltipKandidat />} cursor={{ fill: `${palet.aktual}0f` }} />
                  <Bar dataKey="test_qlike" radius={[4, 4, 0, 0]} isAnimationActive={false}>
                    {data.map((item) => (
                      <Cell
                        key={item.model}
                        fill={item.selected ? palet.aktual : palet.garis}
                        fillOpacity={item.selected ? 0.95 : 0.65}
                      />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>

          {terpilih && terbaikTest && terbaikTest.model !== terpilih.model ? (
            <p className="rounded-lg bg-amber-50 px-3 py-2 text-[11px] leading-relaxed text-amber-800 dark:bg-amber-500/10 dark:text-amber-200 lg:col-span-2">
              <strong>{String(terpilih.model).toUpperCase()}</strong> dipilih berdasarkan QLIKE
              validasi ({formatAngka(terpilih.val_qlike, 4)}). Pada data test,{" "}
              <strong>{String(terbaikTest.model).toUpperCase()}</strong> memiliki QLIKE lebih rendah
              ({formatAngka(terbaikTest.test_qlike, 4)}) dibandingkan model terpilih (
              {formatAngka(terpilih.test_qlike, 4)}). Perbedaan ini perlu diperhatikan dalam
              interpretasi hasil.
            </p>
          ) : null}
        </div>
      )}
    </Kartu>
  );
}
