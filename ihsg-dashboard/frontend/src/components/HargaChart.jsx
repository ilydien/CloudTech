import {
  Area,
  CartesianGrid,
  ComposedChart,
  Line,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { formatAngka, formatPoin, formatTanggal, formatTanggalPanjang, formatVolume, tanggalPendek } from "../lib/format";
import { usePalet } from "../lib/theme";
import { IkonGrafik } from "./icons";
import RangeSelector from "./RangeSelector";
import { Badge, EmptyState, ErrorState, Kartu, KartuHeader, Skeleton } from "./ui";

function BarisTooltip({ label, nilai, warna }) {
  return (
    <div className="flex items-center justify-between gap-6">
      <span className="flex items-center gap-1.5 text-slate-500 dark:text-slate-400">
        <span className="h-1.5 w-1.5 rounded-full" style={{ background: warna }} />
        {label}
      </span>
      <span className="tabular font-semibold text-slate-800 dark:text-slate-100">{nilai}</span>
    </div>
  );
}

function TooltipHarga({ active, payload }) {
  if (!active || !payload || payload.length === 0) return null;
  const titik = payload[0]?.payload;
  if (!titik) return null;

  return (
    <div className="min-w-[190px] rounded-xl border border-slate-200 bg-white/95 px-3.5 py-3 text-xs shadow-xl backdrop-blur dark:border-slate-700 dark:bg-slate-900/95">
      <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">
        {titik.masa_depan ? "Proyeksi" : "Data"}
      </p>
      <p className="mt-0.5 text-sm font-semibold text-slate-800 dark:text-slate-100">
        {formatTanggalPanjang(titik.tanggal)}
      </p>
      <div className="mt-2 space-y-1.5">
        {titik.aktual != null ? (
          <BarisTooltip label="Aktual" nilai={formatPoin(titik.aktual)} warna="#2563eb" />
        ) : null}
        {titik.prediksi != null ? (
          <BarisTooltip
            label={titik.masa_depan ? "Proyeksi" : "Prediksi"}
            nilai={formatPoin(titik.prediksi)}
            warna="#d97706"
          />
        ) : null}
        {titik.selisih != null ? (
          <BarisTooltip label="Selisih" nilai={formatPoin(titik.selisih)} warna="#94a3b8" />
        ) : null}
        {titik.bawah != null && titik.atas != null ? (
          <BarisTooltip
            label="Band"
            nilai={`${formatPoin(titik.bawah)} – ${formatPoin(titik.atas)}`}
            warna="#7c3aed"
          />
        ) : null}
        {titik.volume != null ? (
          <BarisTooltip label="Volume" nilai={formatVolume(titik.volume)} warna="#0ea5e9" />
        ) : null}
      </div>
      {titik.masa_depan ? (
        <p className="mt-2">
          <Badge tone="info">Proyeksi model</Badge>
        </p>
      ) : null}
    </div>
  );
}

function Legenda({ palet, adaBand, adaPrediksiHistoris, adaProyeksi }) {
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-[11px] text-slate-500 dark:text-slate-400">
      <span className="inline-flex items-center gap-1.5">
        <span className="h-0.5 w-5 rounded-full" style={{ background: palet.aktual }} />
        Aktual
      </span>
      {adaPrediksiHistoris ? (
        <span className="inline-flex items-center gap-1.5">
          <span
            className="h-0.5 w-5 rounded-full"
            style={{ backgroundImage: `repeating-linear-gradient(90deg, ${palet.prediksi} 0 4px, transparent 4px 7px)` }}
          />
          Prediksi (backtest)
        </span>
      ) : null}
      {adaProyeksi ? (
        <span className="inline-flex items-center gap-1.5">
          <span className="h-0.5 w-5 rounded-full" style={{ background: palet.forecast }} />
          Proyeksi
        </span>
      ) : null}
      {adaBand ? (
        <span className="inline-flex items-center gap-1.5">
          <span
            className="h-2.5 w-5 rounded-sm"
            style={{ background: `${palet.forecast}22`, border: `1px solid ${palet.forecast}55` }}
          />
          Band interval
        </span>
      ) : null}
    </div>
  );
}

export default function HargaChart({ series, loading, error, onRetry, rentang, onRentang }) {
  const palet = usePalet();
  const titik = series?.titik || [];
  const adaBand = Boolean(series?.ada_band);
  const adaData = titik.length > 0;

  // Pisahkan prediksi historis (backtest) dari proyeksi masa depan. Garis
  // proyeksi diberi anchor di harga aktual terakhir agar menyambung.
  const dataGrafik = titik.map((item) => ({
    ...item,
    prediksi_historis: !item.masa_depan ? item.prediksi : null,
    garis_forecast: item.masa_depan ? item.prediksi : null,
  }));
  const indeksTerakhir = dataGrafik.findIndex(
    (item) => item.tanggal === series?.tanggal_aktual_terakhir
  );
  if (indeksTerakhir >= 0 && dataGrafik[indeksTerakhir + 1]?.masa_depan) {
    dataGrafik[indeksTerakhir].garis_forecast = dataGrafik[indeksTerakhir].aktual;
  }
  const adaPrediksiHistoris = dataGrafik.some((item) => item.prediksi_historis != null);
  const titikProyeksi = dataGrafik.filter((item) => item.masa_depan);
  const adaProyeksi = dataGrafik.some((item) => item.garis_forecast != null);
  const labelProyeksi = titikProyeksi.length
    ? `${titikProyeksi.length} hari · ${formatTanggal(titikProyeksi[0].tanggal)} – ${formatTanggal(
        titikProyeksi[titikProyeksi.length - 1].tanggal
      )}`
    : null;

  // Domain eksplisit: area band memakai stackId, sehingga baseline 0 tidak
  // boleh ikut menentukan skala sumbu Y.
  const nilaiY = titik
    .flatMap((item) => [item.aktual, item.prediksi, item.bawah, item.atas])
    .filter((nilai) => typeof nilai === "number" && Number.isFinite(nilai));
  const minY = nilaiY.length ? Math.floor(Math.min(...nilaiY) - 40) : 0;
  const maxY = nilaiY.length ? Math.ceil(Math.max(...nilaiY) + 40) : 1;

  return (
    <Kartu>
      <KartuHeader
        judul="Harga Aktual dan Proyeksi"
        deskripsi="IHSG harian dalam poin"
        ikon={IkonGrafik}
        aksi={<RangeSelector nilai={rentang} onChange={onRentang} disabled={loading && !adaData} />}
      />

      <div className="flex flex-wrap items-center justify-between gap-2 px-5 pt-4">
        <Legenda
          palet={palet}
          adaBand={adaBand}
          adaPrediksiHistoris={adaPrediksiHistoris}
          adaProyeksi={adaProyeksi}
        />
        {labelProyeksi ? <Badge tone="info">{labelProyeksi}</Badge> : null}
      </div>

      {loading && !adaData ? (
        <div className="px-5 py-6">
          <Skeleton className="h-[300px] w-full rounded-xl sm:h-[360px]" />
        </div>
      ) : error ? (
        <ErrorState error={error} onRetry={onRetry} judul="Grafik harga gagal dimuat" />
      ) : !adaData ? (
        <EmptyState
          judul="Belum ada titik data"
          deskripsi="Layer Gold belum berisi harga aktual pada rentang ini."
        />
      ) : (
        <div className={`h-[300px] w-full px-2 pb-3 pt-2 transition-opacity sm:h-[360px] ${loading ? "opacity-60" : ""}`}>
          <ResponsiveContainer width="100%" height="100%">
            <ComposedChart data={dataGrafik} margin={{ top: 8, right: 14, left: 0, bottom: 0 }}>
              <defs>
                <linearGradient id="gradienAktual" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor={palet.aktual} stopOpacity={0.22} />
                  <stop offset="100%" stopColor={palet.aktual} stopOpacity={0} />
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
                domain={[minY, maxY]}
                allowDataOverflow
                tickFormatter={(nilai) => formatAngka(nilai, 0)}
                tick={{ fill: palet.teks, fontSize: 11 }}
                tickLine={false}
                axisLine={false}
                width={58}
              />
              <Tooltip content={<TooltipHarga />} cursor={{ stroke: palet.garis, strokeDasharray: "4 4" }} />

              {series?.tanggal_aktual_terakhir ? (
                <ReferenceLine
                  x={series.tanggal_aktual_terakhir}
                  stroke={palet.garis}
                  strokeDasharray="4 4"
                />
              ) : null}

              <Area
                type="monotone"
                dataKey="aktual"
                stroke="none"
                fill="url(#gradienAktual)"
                connectNulls={false}
                isAnimationActive={false}
              />
              {adaBand ? (
                <>
                  <Area
                    type="monotone"
                    dataKey="bawah"
                    stackId="band"
                    stroke="none"
                    fill={palet.permukaan}
                    fillOpacity={1}
                    connectNulls={false}
                    isAnimationActive={false}
                  />
                  <Area
                    type="monotone"
                    dataKey="band"
                    stackId="band"
                    stroke={palet.forecast}
                    strokeWidth={1}
                    strokeOpacity={0.35}
                    fill={palet.forecast}
                    fillOpacity={0.16}
                    connectNulls={false}
                    isAnimationActive={false}
                  />
                </>
              ) : null}
              <Line
                type="monotone"
                dataKey="aktual"
                name="Aktual"
                stroke={palet.aktual}
                strokeWidth={2.2}
                dot={false}
                connectNulls={false}
                isAnimationActive={false}
              />
              {adaPrediksiHistoris ? (
                <Line
                  type="monotone"
                  dataKey="prediksi_historis"
                  name="Prediksi (backtest)"
                  stroke={palet.prediksi}
                  strokeWidth={1.6}
                  strokeDasharray="5 4"
                  dot={false}
                  connectNulls={false}
                  isAnimationActive={false}
                />
              ) : null}
              {adaProyeksi ? (
                <Line
                  type="monotone"
                  dataKey="garis_forecast"
                  name="Proyeksi"
                  stroke={palet.forecast}
                  strokeWidth={2.4}
                  dot={{ r: 2.6, strokeWidth: 0, fill: palet.forecast }}
                  activeDot={{ r: 4 }}
                  connectNulls={false}
                  isAnimationActive={false}
                />
              ) : null}
            </ComposedChart>
          </ResponsiveContainer>
        </div>
      )}
    </Kartu>
  );
}
