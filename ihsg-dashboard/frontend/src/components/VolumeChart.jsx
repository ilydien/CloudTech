import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { formatTanggal, formatVolume, formatVolumeSingkat, tanggalPendek } from "../lib/format";
import { usePalet } from "../lib/theme";
import { IkonBasisData } from "./icons";
import { EmptyState, ErrorState, Kartu, KartuHeader, Skeleton } from "./ui";

function TooltipVolume({ active, payload }) {
  if (!active || !payload || payload.length === 0) return null;
  const titik = payload[0]?.payload;
  if (!titik) return null;
  return (
    <div className="rounded-xl border border-slate-200 bg-white/95 px-3.5 py-2.5 text-xs shadow-xl backdrop-blur dark:border-slate-700 dark:bg-slate-900/95">
      <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">Volume</p>
      <p className="mt-0.5 font-semibold text-slate-800 dark:text-slate-100">
        {formatTanggal(titik.tanggal)}
      </p>
      <p className="tabular mt-1 text-sm font-semibold text-sky-600 dark:text-sky-400">
        {formatVolume(titik.volume)}
      </p>
    </div>
  );
}

export default function VolumeChart({ series, loading, error, onRetry }) {
  const palet = usePalet();
  const data = (series?.titik || []).filter((titik) => titik.volume != null);

  return (
    <Kartu className="flex h-full flex-col">
      <KartuHeader
        judul="Volume Perdagangan"
        deskripsi="Jumlah saham yang diperdagangkan"
        ikon={IkonBasisData}
      />
      <div className="flex flex-1 flex-col justify-center">
        {loading && data.length === 0 ? (
          <div className="px-5 py-6">
            <Skeleton className="h-[220px] w-full rounded-xl" />
          </div>
        ) : error ? (
          <ErrorState error={error} onRetry={onRetry} judul="Grafik volume gagal dimuat" />
        ) : !series?.ada_volume || data.length === 0 ? (
          <EmptyState
            judul="Volume tidak tersedia"
            deskripsi="Kolom volume tidak ditemukan pada file Gold. Grafik ini tampil otomatis bila kolom volume/vol ada."
          />
        ) : (
          <div className={`h-[220px] w-full px-2 pb-3 pt-4 transition-opacity ${loading ? "opacity-60" : ""}`}>
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={data} margin={{ top: 4, right: 14, left: 0, bottom: 0 }}>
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
                  tickFormatter={formatVolumeSingkat}
                  tick={{ fill: palet.teks, fontSize: 11 }}
                  tickLine={false}
                  axisLine={false}
                  width={52}
                />
                <Tooltip content={<TooltipVolume />} cursor={{ fill: `${palet.volume}14` }} />
                <Bar
                  dataKey="volume"
                  fill={palet.volume}
                  fillOpacity={0.75}
                  radius={[3, 3, 0, 0]}
                  maxBarSize={16}
                  isAnimationActive={false}
                />
              </BarChart>
            </ResponsiveContainer>
          </div>
        )}
      </div>
    </Kartu>
  );
}
