import { useState } from "react";
import {
  CartesianGrid,
  ComposedChart,
  Line,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { formatAngka, formatTanggal, formatTanggalPanjang, tanggalPendek } from "../lib/format";
import { usePalet } from "../lib/theme";
import { IkonAktivitas } from "./icons";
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

function TooltipVolatilitas({ active, payload, tampilan }) {
  if (!active || !payload || payload.length === 0) return null;
  const titik = payload[0]?.payload;
  if (!titik) return null;

  return (
    <div className="min-w-[210px] rounded-xl border border-slate-200 bg-white/95 px-3.5 py-3 text-xs shadow-xl backdrop-blur dark:border-slate-700 dark:bg-slate-900/95">
      <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">
        {titik.masa_depan ? `Proyeksi H${titik.horizon ?? ""}` : "Evaluasi harian"}
      </p>
      <p className="mt-0.5 text-sm font-semibold text-slate-800 dark:text-slate-100">
        {formatTanggalPanjang(titik.tanggal)}
      </p>
      <div className="mt-2 space-y-1.5">
        {titik.varians_aktual != null ? (
          <BarisTooltip
            label="Aktual"
            nilai={
              tampilan === "sigma"
                ? `σ ${formatAngka(titik.sigma_aktual, 2)} %`
                : `${formatAngka(titik.varians_aktual, 4)} %²`
            }
            warna="#2563eb"
          />
        ) : null}
        {titik.varians_prediksi != null ? (
          <BarisTooltip
            label="Prediksi"
            nilai={
              tampilan === "sigma"
                ? `σ ${formatAngka(titik.sigma_prediksi, 2)} %`
                : `${formatAngka(titik.varians_prediksi, 4)} %²`
            }
            warna="#d97706"
          />
        ) : null}
        {titik.varians_forward != null ? (
          <BarisTooltip
            label="Proyeksi"
            nilai={
              tampilan === "sigma"
                ? `σ ${formatAngka(titik.sigma_forward_harian, 2)} %`
                : `${formatAngka(titik.varians_forward, 4)} %²`
            }
            warna="#7c3aed"
          />
        ) : null}
        {titik.sigma_forward_tahunan != null ? (
          <BarisTooltip
            label="Sigma tahunan"
            nilai={`${formatAngka(titik.sigma_forward_tahunan, 2)} %`}
            warna="#0ea5e9"
          />
        ) : null}
        {titik.regime ? (
          <BarisTooltip label="Regime" nilai={String(titik.regime).toUpperCase()} warna="#94a3b8" />
        ) : null}
      </div>
    </div>
  );
}

function Legenda({ palet, adaPrediksi, adaForward, tampilan }) {
  const satuan = tampilan === "sigma" ? "σ" : "";
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-[11px] text-slate-500 dark:text-slate-400">
      <span className="inline-flex items-center gap-1.5">
        <span className="h-0.5 w-5 rounded-full" style={{ background: palet.aktual }} />
        {satuan} Aktual
      </span>
      {adaPrediksi ? (
        <span className="inline-flex items-center gap-1.5">
          <span
            className="h-0.5 w-5 rounded-full"
            style={{ backgroundImage: `repeating-linear-gradient(90deg, ${palet.prediksi} 0 4px, transparent 4px 7px)` }}
          />
          {satuan} Prediksi
        </span>
      ) : null}
      {adaForward ? (
        <span className="inline-flex items-center gap-1.5">
          <span className="h-0.5 w-5 rounded-full" style={{ background: palet.forecast }} />
          {satuan} Proyeksi forward
        </span>
      ) : null}
    </div>
  );
}

function Segmen({ nilai, onChange }) {
  return (
    <div className="inline-flex rounded-lg bg-slate-100 p-1 dark:bg-slate-800">
      {[
        { id: "sigma", label: "σ harian (%)" },
        { id: "varians", label: "Varians (%²)" },
      ].map((item) => (
        <button
          key={item.id}
          type="button"
          onClick={() => onChange(item.id)}
          aria-pressed={nilai === item.id}
          className={`rounded-md px-2.5 py-1 text-[11px] font-semibold transition ${
            nilai === item.id
              ? "bg-white text-slate-900 shadow-sm dark:bg-slate-700 dark:text-white"
              : "text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200"
          }`}
        >
          {item.label}
        </button>
      ))}
    </div>
  );
}

export default function VolatilitasChart({ series, loading, error, onRetry, rentang, onRentang }) {
  const palet = usePalet();
  const [tampilan, setTampilan] = useState("sigma");
  const titik = series?.titik || [];
  const adaData = titik.length > 0;

  const ubah = (nilai) => {
    if (nilai == null || !Number.isFinite(nilai)) return null;
    return tampilan === "sigma" ? Math.sqrt(Math.max(nilai, 0)) : nilai;
  };

  // Sambungkan garis forward dengan titik terakhir yang punya nilai aktual
  // agar proyeksi tidak terlihat melayang.
  const dataGrafik = titik.map((item) => ({
    ...item,
    aktual_tampil: ubah(item.varians_aktual),
    prediksi_tampil: ubah(item.varians_prediksi),
    forward_tampil: item.masa_depan ? ubah(item.varians_forward) : null,
  }));
  const indeksTerakhir = dataGrafik.findIndex(
    (item) => item.tanggal === series?.tanggal_aktual_terakhir
  );
  if (indeksTerakhir >= 0 && dataGrafik[indeksTerakhir + 1]?.masa_depan) {
    dataGrafik[indeksTerakhir].forward_tampil =
      dataGrafik[indeksTerakhir].aktual_tampil ?? dataGrafik[indeksTerakhir].prediksi_tampil;
  }

  const adaAktual = dataGrafik.some((item) => item.aktual_tampil != null);
  const adaPrediksi = dataGrafik.some((item) => item.prediksi_tampil != null);
  const titikForward = dataGrafik.filter((item) => item.masa_depan && item.forward_tampil != null);
  const adaForward = titikForward.length > 0;
  const labelForward = titikForward.length
    ? `H1–H${titikForward.length} · ${formatTanggal(titikForward[0].tanggal)} – ${formatTanggal(
        titikForward[titikForward.length - 1].tanggal
      )}`
    : null;

  const nilaiY = titik
    .flatMap((item) => [item.varians_aktual, item.varians_prediksi, item.varians_forward])
    .map(ubah)
    .filter((nilai) => typeof nilai === "number" && Number.isFinite(nilai));
  const maxY = nilaiY.length ? Math.max(...nilaiY) : 1;

  const deskripsi =
    tampilan === "sigma"
      ? "Sigma harian IHSG (%) dan jalur forward model"
      : "Varians harian IHSG (%²) dan jalur forward model";

  return (
    <Kartu>
      <KartuHeader
        judul="Volatilitas Aktual dan Prediksi"
        deskripsi={deskripsi}
        ikon={IkonAktivitas}
        aksi={<RangeSelector nilai={rentang} onChange={onRentang} disabled={loading && !adaData} />}
      />

      <div className="flex flex-wrap items-center justify-between gap-2 px-5 pt-4">
        <div className="flex flex-wrap items-center gap-3">
          <Segmen nilai={tampilan} onChange={setTampilan} />
          <Legenda
            palet={palet}
            adaPrediksi={adaPrediksi}
            adaForward={adaForward}
            tampilan={tampilan}
          />
        </div>
        {labelForward ? <Badge tone="info">{labelForward}</Badge> : null}
      </div>

      {loading && !adaData ? (
        <div className="px-5 py-6">
          <Skeleton className="h-[300px] w-full rounded-xl sm:h-[340px]" />
        </div>
      ) : error ? (
        <ErrorState error={error} onRetry={onRetry} judul="Grafik volatilitas gagal dimuat" />
      ) : !adaData ? (
        <EmptyState
          judul="Belum ada titik volatilitas"
          deskripsi="Tabel vol_eval dan predictions di Gold belum berisi data yang bisa digambar."
        />
      ) : (
        <div className={`h-[300px] w-full px-2 pb-3 pt-2 transition-opacity sm:h-[340px] ${loading ? "opacity-60" : ""}`}>
          <ResponsiveContainer width="100%" height="100%">
            <ComposedChart data={dataGrafik} margin={{ top: 8, right: 14, left: 0, bottom: 0 }}>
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
                domain={[0, Math.ceil(maxY * 1.15 * 100) / 100]}
                tickFormatter={(nilai) => formatAngka(nilai, tampilan === "sigma" ? 1 : 2)}
                tick={{ fill: palet.teks, fontSize: 11 }}
                tickLine={false}
                axisLine={false}
                width={52}
                unit={tampilan === "sigma" ? "%" : ""}
                tickCount={5}
              />
              <Tooltip
                content={<TooltipVolatilitas tampilan={tampilan} />}
                cursor={{ stroke: palet.garis, strokeDasharray: "4 4" }}
              />

              {series?.tanggal_aktual_terakhir ? (
                <ReferenceLine
                  x={series.tanggal_aktual_terakhir}
                  stroke={palet.garis}
                  strokeDasharray="4 4"
                />
              ) : null}

              {adaAktual ? (
                <Line
                  type="monotone"
                  dataKey="aktual_tampil"
                  name="Aktual"
                  stroke={palet.aktual}
                  strokeWidth={2}
                  dot={false}
                  connectNulls={false}
                  isAnimationActive={false}
                />
              ) : null}
              {adaPrediksi ? (
                <Line
                  type="monotone"
                  dataKey="prediksi_tampil"
                  name="Prediksi"
                  stroke={palet.prediksi}
                  strokeWidth={1.8}
                  strokeDasharray="5 4"
                  dot={false}
                  connectNulls={false}
                  isAnimationActive={false}
                />
              ) : null}
              {adaForward ? (
                <Line
                  type="monotone"
                  dataKey="forward_tampil"
                  name="Proyeksi forward"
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
