import { Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { formatAngka, formatTanggal, tanggalPendek } from "../lib/format";
import { usePalet } from "../lib/theme";
import { IkonAktivitas } from "./icons";
import { EmptyState, ErrorState, Kartu, KartuHeader, Skeleton } from "./ui";

function TooltipGalat({ active, payload }) {
  if (!active || !payload || payload.length === 0) return null;
  const titik = payload[0]?.payload;
  if (!titik) return null;
  return (
    <div className="min-w-[180px] rounded-xl border border-slate-200 bg-white/95 px-3.5 py-2.5 text-xs shadow-xl backdrop-blur dark:border-slate-700 dark:bg-slate-900/95">
      <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">
        Galat varians
      </p>
      <p className="mt-0.5 font-semibold text-slate-800 dark:text-slate-100">
        {formatTanggal(titik.tanggal)}
      </p>
      <div className="mt-1.5 space-y-1">
        <p className="flex justify-between gap-5">
          <span className="text-slate-500 dark:text-slate-400">Varians aktual</span>
          <span className="tabular font-semibold">{formatAngka(titik.aktual, 4)}</span>
        </p>
        <p className="flex justify-between gap-5">
          <span className="text-slate-500 dark:text-slate-400">Varians prediksi</span>
          <span className="tabular font-semibold">{formatAngka(titik.prediksi, 4)}</span>
        </p>
        <p className="flex justify-between gap-5">
          <span className="text-slate-500 dark:text-slate-400">Galat</span>
          <span className="tabular font-semibold text-rose-600 dark:text-rose-400">
            {formatAngka(titik.galat_abs, 4)}
          </span>
        </p>
      </div>
    </div>
  );
}

export default function GalatChart({ evaluasi, loading, error, onRetry }) {
  const palet = usePalet();
  const data = (evaluasi?.titik || []).filter((titik) => titik.galat_abs != null);
  const rataRata = data.length
    ? data.reduce((jumlah, titik) => jumlah + titik.galat_abs, 0) / data.length
    : null;

  return (
    <Kartu className="flex h-full flex-col">
      <KartuHeader
        judul="Galat Varians"
        deskripsi={
          rataRata != null
            ? `Rata-rata ${formatAngka(rataRata, 4)} pada ${formatAngka(data.length, 0)} hari`
            : "Selisih absolut varians aktual dan prediksi"
        }
        ikon={IkonAktivitas}
      />
      <div className="flex flex-1 flex-col justify-center">
        {loading && data.length === 0 ? (
          <div className="px-5 py-6">
            <Skeleton className="h-[220px] w-full rounded-xl" />
          </div>
        ) : error ? (
          <ErrorState error={error} onRetry={onRetry} judul="Grafik galat gagal dimuat" />
        ) : data.length === 0 ? (
          <EmptyState
            judul="Galat belum tersedia"
            deskripsi="Butuh pasangan varians aktual dan prediksi pada tanggal yang sama."
          />
        ) : (
          <div className={`h-[220px] w-full px-2 pb-3 pt-4 transition-opacity ${loading ? "opacity-60" : ""}`}>
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={data} margin={{ top: 4, right: 14, left: 0, bottom: 0 }}>
                <defs>
                  <linearGradient id="gradienGalat" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor={palet.galat} stopOpacity={0.3} />
                    <stop offset="100%" stopColor={palet.galat} stopOpacity={0.02} />
                  </linearGradient>
                </defs>
                <CartesianGrid stroke={palet.grid} strokeDasharray="3 3" vertical={false} />
                <XAxis
                  dataKey="tanggal"
                  tickFormatter={tanggalPendek}
                  tick={{ fill: palet.teks, fontSize: 11 }}
                  tickLine={false}
                  axisLine={{ stroke: palet.grid }}
                  minTickGap={30}
                  tickMargin={8}
                />
                <YAxis
                  domain={[0, "auto"]}
                  tickFormatter={(nilai) => formatAngka(nilai, 1)}
                  tick={{ fill: palet.teks, fontSize: 11 }}
                  tickLine={false}
                  axisLine={false}
                  width={44}
                />
                <Tooltip content={<TooltipGalat />} cursor={{ stroke: palet.garis, strokeDasharray: "4 4" }} />
                <Area
                  type="monotone"
                  dataKey="galat_abs"
                  stroke={palet.galat}
                  strokeWidth={1.8}
                  fill="url(#gradienGalat)"
                  isAnimationActive={false}
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        )}
      </div>
    </Kartu>
  );
}
