import { useState } from "react";
import { Link } from "react-router-dom";
import { useApi } from "../api/hooks";
import ForecastTable from "../components/ForecastTable";
import HargaChart from "../components/HargaChart";
import SummaryCards from "../components/SummaryCards";
import TabelData from "../components/TabelData";
import VolumeChart from "../components/VolumeChart";
import { PeringatanData } from "../components/ui";
import { IkonKiri } from "../components/icons";

export default function HargaPage() {
  const [rentang, setRentang] = useState("1M");
  const [halaman, setHalaman] = useState(1);

  const ringkasan = useApi("/api/prediksi/ringkasan");
  const series = useApi(`/api/prediksi/series?range=${rentang}`);
  const tabel = useApi(`/api/prediksi/tabel?jenis=harga&page=${halaman}&size=10`);

  const peringatan =
    ringkasan.data?.meta?.peringatan ||
    series.data?.meta?.peringatan ||
    tabel.data?.meta?.peringatan ||
    [];
  const mode = ringkasan.data?.meta?.mode || series.data?.meta?.mode;

  return (
    <div className="space-y-5">
      <PeringatanData peringatan={peringatan} mode={mode} />

      <div className="rounded-xl border border-slate-200 bg-white px-4 py-3 text-xs leading-relaxed text-slate-500 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-400">
        Harga di halaman ini adalah <strong className="font-semibold text-slate-700 dark:text-slate-200">turunan</strong>{" "}
        dari model volatilitas: median dan rentang harga dibentuk dari varians yang diprediksi.
        Angka utamanya tetap ada di halaman Prediksi Volatilitas.
      </div>

      <SummaryCards
        ringkasan={ringkasan.data}
        loading={ringkasan.loading && !ringkasan.data}
        error={ringkasan.error}
        onRetry={ringkasan.reload}
      />

      <div className="grid gap-5 xl:grid-cols-3">
        <div className="min-w-0 xl:col-span-2">
          <HargaChart
            series={series.data}
            loading={series.loading && !series.data}
            error={series.error}
            onRetry={series.reload}
            rentang={rentang}
            onRentang={setRentang}
          />
        </div>
        {series.data?.ada_volume ? (
          <VolumeChart
            series={series.data}
            loading={series.loading && !series.data}
            error={series.error}
            onRetry={series.reload}
          />
        ) : null}
      </div>

      <ForecastTable
        titik={series.data?.titik}
        hargaTerakhir={ringkasan.data?.harga_terakhir}
        info={ringkasan.data}
        loading={series.loading && !series.data}
        error={series.error}
        onRetry={series.reload}
      />

      <TabelData
        tabel={tabel.data}
        loading={tabel.loading}
        error={tabel.error}
        onRetry={tabel.reload}
        onHalaman={setHalaman}
        jenis="harga"
      />

      <div className="flex justify-start">
        <Link to="/" className="tombol">
          <IkonKiri />
          Kembali ke Prediksi Volatilitas
        </Link>
      </div>
    </div>
  );
}
