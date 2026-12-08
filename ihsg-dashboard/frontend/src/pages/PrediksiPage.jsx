import { useState } from "react";
import { useApi } from "../api/hooks";
import GalatChart from "../components/GalatChart";
import HorizonVolatilitas from "../components/HorizonVolatilitas";
import KontrolPipeline from "../components/KontrolPipeline";
import MetrikCards from "../components/MetrikCards";
import RegimeEval from "../components/RegimeEval";
import TabelData from "../components/TabelData";
import VolatilitasCards from "../components/VolatilitasCards";
import VolatilitasChart from "../components/VolatilitasChart";
import { PeringatanData } from "../components/ui";

export default function PrediksiPage() {
  const [rentang, setRentang] = useState("1Y");
  const [halaman, setHalaman] = useState(1);

  const ringkasan = useApi("/api/prediksi/volatilitas/ringkasan");
  const series = useApi(`/api/prediksi/volatilitas/series?range=${rentang}`);
  const horizon = useApi("/api/prediksi/volatilitas/horizon");
  const metrik = useApi("/api/prediksi/metrik");
  const evaluasi = useApi("/api/prediksi/evaluasi");
  const tabel = useApi(`/api/prediksi/tabel?jenis=volatilitas&page=${halaman}&size=10`);

  const peringatan =
    ringkasan.data?.meta?.peringatan ||
    series.data?.meta?.peringatan ||
    tabel.data?.meta?.peringatan ||
    [];
  const mode = ringkasan.data?.meta?.mode || series.data?.meta?.mode;

  return (
    <div className="space-y-5">
      <PeringatanData peringatan={peringatan} mode={mode} />

      <KontrolPipeline />

      <VolatilitasCards
        ringkasan={ringkasan.data}
        loading={ringkasan.loading && !ringkasan.data}
        error={ringkasan.error}
        onRetry={ringkasan.reload}
      />

      <div className="grid gap-5 xl:grid-cols-3">
        <div className="min-w-0 xl:col-span-2">
          <VolatilitasChart
            series={series.data}
            loading={series.loading && !series.data}
            error={series.error}
            onRetry={series.reload}
            rentang={rentang}
            onRentang={setRentang}
          />
        </div>
        <MetrikCards
          metrik={metrik.data}
          loading={metrik.loading && !metrik.data}
          error={metrik.error}
          onRetry={metrik.reload}
        />
      </div>

      <div className="grid gap-5 lg:grid-cols-2">
        <HorizonVolatilitas
          data={horizon.data}
          loading={horizon.loading && !horizon.data}
          error={horizon.error}
          onRetry={horizon.reload}
        />
        <RegimeEval
          regime={ringkasan.data?.regime_evaluasi}
          loading={ringkasan.loading && !ringkasan.data}
        />
      </div>

      <GalatChart
        evaluasi={evaluasi.data}
        loading={evaluasi.loading && !evaluasi.data}
        error={evaluasi.error}
        onRetry={evaluasi.reload}
      />

      <TabelData
        tabel={tabel.data}
        loading={tabel.loading}
        error={tabel.error}
        onRetry={tabel.reload}
        onHalaman={setHalaman}
        jenis="volatilitas"
      />
    </div>
  );
}
