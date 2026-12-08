import { CartesianGrid, ComposedChart, Line, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { formatAngka, formatTanggal, tanggalPendek } from "../lib/format";
import { usePalet } from "../lib/theme";
import { IkonAktivitas } from "./icons";
import { EmptyState, ErrorState, Kartu, KartuHeader, Skeleton } from "./ui";

function TooltipVarians({ active, payload }) {
  if (!active || !payload || payload.length === 0) return null;
  const titik = payload[0]?.payload;
  if (!titik) return null;
  return (
    <div className="min-w-[190px] rounded-xl border border-slate-200 bg-white/95 px-3.5 py-2.5 text-xs shadow-xl backdrop-blur dark:border-slate-700 dark:bg-slate-900/95">
      <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">Varians</p>
      <p className="mt-0.5 font-semibold text-slate-800 dark:text-slate-100">
        {formatTanggal(titik.tanggal)}
      </p>
      <div className="mt-1.5 space-y-1">
        <p className="flex justify-between gap-5">
          <span className="text-slate-500 dark:text-slate-400">Aktual</span>
          <span className="tabular font-semibold">{formatAngka(titik.aktual, 4)}</span>
        </p>
        <p className="flex justify-between gap-5">
          <span className="text-slate-500 dark:text-slate-400">Prediksi</span>
          <span className="tabular font-semibold">{formatAngka(titik.prediksi, 4)}</span>
        </p>
        <p className="flex justify-between gap-5">
          <span className="text-slate-500 dark:text-slate-400">Selisih</span>
          <span className="tabular font-semibold">{formatAngka(titik.selisih, 4)}</span>
        </p>
      </div>
    </div>
  );
}

export default function VariansChart({ evaluasi, loading, error, onRetry }) {
  const palet = usePalet();
  const data = (evaluasi?.titik || []).filter(
    (titik) => titik.aktual != null && titik.prediksi != null
  );

  return (
    <Kartu className="flex h-full flex-col">
      <KartuHeader
        judul="Varians Aktual dan Prediksi"
        deskripsi={
          data.length
            ? `${formatAngka(data.length, 0)} hari evaluasi · model ${String(evaluasi?.model || "—").toUpperCase()}`
            : "Evaluasi model volatilitas"
        }
        ikon={IkonAktivitas}
      />
      <div className="flex flex-1 flex-col justify-center">
        {loading && data.length === 0 ? (
          <div className="px-5 py-6">
            <Skeleton className="h-[220px] w-full rounded-xl" />
          </div>
        ) : error ? (
          <ErrorState error={error} onRetry={onRetry} judul="Grafik varians gagal dimuat" />
        ) : data.length === 0 ? (
          <EmptyState
            judul="Evaluasi varians tidak tersedia"
            deskripsi="Tabel vol_eval belum berisi pasangan varians aktual dan prediksi."
          />
        ) : (
          <div className={`h-[220px] w-full px-2 pb-3 pt-4 transition-opacity ${loading ? "opacity-60" : ""}`}>
            <ResponsiveContainer width="100%" height="100%">
              <ComposedChart data={data} margin={{ top: 4, right: 14, left: 0, bottom: 0 }}>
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
                  tickFormatter={(nilai) => formatAngka(nilai, 1)}
                  tick={{ fill: palet.teks, fontSize: 11 }}
                  tickLine={false}
                  axisLine={false}
                  width={44}
                />
                <Tooltip content={<TooltipVarians />} cursor={{ stroke: palet.garis, strokeDasharray: "4 4" }} />
                <Line
                  type="monotone"
                  dataKey="aktual"
                  name="Varians aktual"
                  stroke={palet.aktual}
                  strokeWidth={1.8}
                  dot={false}
                  isAnimationActive={false}
                />
                <Line
                  type="monotone"
                  dataKey="prediksi"
                  name="Varians prediksi"
                  stroke={palet.prediksi}
                  strokeWidth={1.6}
                  strokeDasharray="5 4"
                  dot={false}
                  isAnimationActive={false}
                />
              </ComposedChart>
            </ResponsiveContainer>
          </div>
        )}
      </div>
    </Kartu>
  );
}
