import { formatAngka } from "../lib/format";
import { IkonAktivitas } from "./icons";
import { Badge, EmptyState, ErrorState, Kartu, KartuHeader, Skeleton } from "./ui";

const LABEL_METRIK_MODEL = {
  val_qlike: "QLIKE (val)",
  qlike_test: "QLIKE (test)",
  qlike_val: "QLIKE (val)",
  rmse_vol_test: "RMSE vol (test)",
  rmse_vol_val: "RMSE vol (val)",
};

export default function MetrikCards({ metrik, loading, error, onRetry }) {
  const nilai = metrik?.metrik || {};
  const sumber = metrik?.sumber;
  const satuan = metrik?.satuan || "poin";
  const varian = satuan === "varians";
  const judul = varian ? "Metrik Volatilitas" : "Metrik Model";
  const deskripsi = varian
    ? "Perbandingan varians aktual dan prediksi model"
    : "Evaluasi akurasi prediksi";

  const indikator = [
    { kunci: "mae", label: "MAE", desimal: 4, satuan: varian ? "%²" : "poin" },
    { kunci: "rmse", label: "RMSE", desimal: 4, satuan: varian ? "%²" : "poin" },
    { kunci: "mape", label: "MAPE", desimal: 2, satuan: "%" },
  ];

  const isi = () => {
    if (loading) {
      return (
        <div className="grid grid-cols-2 gap-3 p-5">
          {Array.from({ length: 3 }).map((_, indeks) => (
            <div key={indeks} className="rounded-xl bg-slate-50 p-4 dark:bg-slate-800/60">
              <Skeleton className="h-3 w-10" />
              <Skeleton className="mt-3 h-6 w-20" />
              <Skeleton className="mt-2 h-2.5 w-16" />
            </div>
          ))}
        </div>
      );
    }
    if (error) return <ErrorState error={error} onRetry={onRetry} judul="Metrik gagal dimuat" />;
    if (!metrik || ["mae", "rmse", "mape"].every((kunci) => nilai[kunci] == null)) {
      return (
        <EmptyState
          judul="Metrik belum tersedia"
          deskripsi="Butuh pasangan aktual dan prediksi pada tabel evaluasi (mis. vol_eval)."
        />
      );
    }

    const metrikModel = Object.fromEntries(
      Object.entries(metrik.metrik_model || {}).filter(([kunci]) => kunci !== "val_r2_oos"),
    );

    return (
      <>
        <div className="grid grid-cols-2 gap-3 p-5">
          {indikator.map((item) => (
            <div
              key={item.kunci}
              className="rounded-xl border border-slate-100 bg-slate-50 p-4 dark:border-slate-800 dark:bg-slate-800/60"
            >
              <p className="label-kecil">{item.label}</p>
              <p className="tabular mt-1.5 text-xl font-semibold text-slate-900 dark:text-white">
                {formatAngka(nilai[item.kunci], item.desimal)}
                {item.satuan ? (
                  <span className="ml-1 text-[11px] font-medium text-slate-400">{item.satuan}</span>
                ) : null}
              </p>
            </div>
          ))}
        </div>

        {Object.keys(metrikModel).length > 0 ? (
          <div className="border-t border-slate-100 px-5 py-3 dark:border-slate-800">
            <p className="label-kecil">Metrik tambahan dari tabel metrics</p>
            <div className="mt-2 flex flex-wrap gap-1.5">
              {Object.entries(metrikModel).map(([kunci, angka]) => (
                <span
                  key={kunci}
                  className="inline-flex items-center gap-1 rounded-lg bg-slate-50 px-2 py-1 text-[10px] text-slate-500 dark:bg-slate-800/60 dark:text-slate-400"
                >
                  <span>{LABEL_METRIK_MODEL[kunci] || kunci}</span>
                  <span className="tabular font-semibold text-slate-700 dark:text-slate-200">
                    {formatAngka(angka, 4)}
                  </span>
                </span>
              ))}
            </div>
          </div>
        ) : null}

        <div className="border-t border-slate-100 px-5 py-3 text-[11px] leading-relaxed text-slate-500 dark:border-slate-800 dark:text-slate-400">
          {metrik.catatan}
          {varian ? " MAPE dapat meningkat ketika varians aktual mendekati nol." : ""}
          {metrik.jumlah_observasi
            ? ` (${formatAngka(metrik.jumlah_observasi, 0)} observasi)`
            : null}
        </div>
      </>
    );
  };

  return (
    <Kartu className="flex h-full flex-col">
      <KartuHeader
        judul={judul}
        deskripsi={deskripsi}
        ikon={IkonAktivitas}
        aksi={
          sumber ? (
            <Badge
              tone={
                sumber === "mlartifacts" || sumber === "vol_eval"
                  ? "info"
                  : sumber === "dihitung"
                    ? "netral"
                    : "peringatan"
              }
            >
              {sumber === "vol_eval" ? "vol_eval" : sumber}
            </Badge>
          ) : null
        }
      />
      <div className="flex flex-1 flex-col">{isi()}</div>
    </Kartu>
  );
}
