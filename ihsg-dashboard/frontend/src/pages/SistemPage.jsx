import { useApi } from "../api/hooks";
import DataQuality from "../components/DataQuality";
import HealthPanel from "../components/HealthPanel";
import KandidatModel from "../components/KandidatModel";
import LayerStatus from "../components/LayerStatus";
import MedallionDiagram from "../components/MedallionDiagram";
import MetrikHorizon from "../components/MetrikHorizon";
import ModelInfo from "../components/ModelInfo";
import RegimeEval from "../components/RegimeEval";
import RiwayatTrain from "../components/RiwayatTrain";
import { IkonAwan, IkonLapisan } from "../components/icons";
import { Badge, Kartu, KartuHeader, PeringatanData } from "../components/ui";

const TEKNOLOGI = [
  "Azure Blob Storage",
  "Azure Container Registry",
  "Azure Container Apps",
  "Application Insights",
  "Azure Functions",
  "FastAPI",
  "React + Vite",
  "Recharts",
  "Parquet / Delta Lake",
];

export default function SistemPage() {
  const layers = useApi("/api/sistem/layers");
  const model = useApi("/api/sistem/model");
  const evaluasi = useApi("/api/sistem/evaluasi");

  const peringatan =
    evaluasi.data?.meta?.peringatan || model.data?.meta?.peringatan || layers.data?.meta?.peringatan || [];
  const mode = evaluasi.data?.meta?.mode || layers.data?.mode || model.data?.mode;
  const kandidat = evaluasi.data?.candidates || [];

  return (
    <div className="space-y-5">
      <PeringatanData peringatan={peringatan} mode={mode} />

      <HealthPanel />

      <Kartu>
        <KartuHeader
          judul="Arsitektur Medallion"
          deskripsi="Bronze → Silver → Gold → Model → Dashboard"
          ikon={IkonLapisan}
        />
        <div className="p-5">
          <MedallionDiagram />
        </div>
      </Kartu>

      <LayerStatus
        layers={layers.data?.layers}
        loading={layers.loading}
        error={layers.error}
        onRetry={layers.reload}
        mode={layers.data?.mode || mode}
      />

      <div className="grid gap-5 xl:grid-cols-3">
        <div className="min-w-0 xl:col-span-2">
          <ModelInfo
            data={model.data}
            loading={model.loading}
            error={model.error}
            onRetry={model.reload}
            mode={model.data?.mode || mode}
          />
        </div>
        <RegimeEval regime={evaluasi.data?.regime} loading={evaluasi.loading} />
      </div>

      <RiwayatTrain
        runs={evaluasi.data?.runs}
        loading={evaluasi.loading}
        error={evaluasi.error}
        onRetry={evaluasi.reload}
      />

      <KandidatModel
        candidates={kandidat}
        asOf={evaluasi.data?.as_of}
        loading={evaluasi.loading}
        error={evaluasi.error}
        onRetry={evaluasi.reload}
      />

      <MetrikHorizon
        metrics={evaluasi.data?.metrics}
        loading={evaluasi.loading}
        error={evaluasi.error}
        onRetry={evaluasi.reload}
      />

      <DataQuality
        rows={evaluasi.data?.data_quality}
        loading={evaluasi.loading}
        error={evaluasi.error}
        onRetry={evaluasi.reload}
      />

      <Kartu>
        <KartuHeader
          judul="Teknologi"
          deskripsi="Layanan dan pustaka utama yang digunakan"
          ikon={IkonAwan}
        />
        <div className="flex flex-wrap gap-2 p-5">
          {TEKNOLOGI.map((item) => (
            <Badge key={item} tone="netral">
              {item}
            </Badge>
          ))}
        </div>
      </Kartu>
    </div>
  );
}
