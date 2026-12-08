import { formatAngka, formatTanggalJam, formatTanggalPanjang } from "../lib/format";
import { IkonCpu, IkonPeringatan } from "./icons";
import { Badge, ErrorState, Kartu, KartuHeader, Skeleton } from "./ui";

const LABEL_METRIK = {
  val_qlike: "QLIKE (val)",
  qlike_test: "QLIKE (test)",
  qlike_val: "QLIKE (val)",
  rmse_vol_test: "RMSE vol (test)",
  rmse_vol_val: "RMSE vol (val)",
};

function tampilTanggal(nilai) {
  if (!nilai) return "—";
  const teks = String(nilai);
  return teks.length <= 10 ? formatTanggalPanjang(teks) : formatTanggalJam(teks);
}

function Field({ label, children }) {
  return (
    <div className="min-w-0">
      <dt className="label-kecil">{label}</dt>
      <dd className="mt-1 text-sm text-slate-700 dark:text-slate-200">{children}</dd>
    </div>
  );
}

export default function ModelInfo({ data, loading, error, onRetry, mode }) {
  const model = data?.model;
  const metrik = model?.metrik || {};
  const adaMetrik = ["mae", "rmse", "mape"].some((kunci) => metrik[kunci] != null);
  const metrikModel = Object.fromEntries(
    Object.entries(model?.metrik_model || {}).filter(([kunci]) => kunci !== "val_r2_oos"),
  );

  const badge = model?.tersedia ? (
    <Badge tone={model.sumber_file && model.sumber_file.length > 0 ? "info" : "sukses"}>
      {(model.sumber_file || []).some((berkas) => String(berkas).includes("champion"))
        ? "model aktif"
        : model.sumber_file && model.sumber_file.length > 0
          ? "artefak model"
          : "metadata"}
    </Badge>
  ) : (
    <Badge tone="peringatan">tidak tersedia</Badge>
  );

  return (
    <Kartu className="h-full">
      <KartuHeader
        judul="Informasi Model"
        deskripsi="Algoritma, versi, periode latih, dan fitur"
        ikon={IkonCpu}
        aksi={
          <>
            {mode === "dummy" ? <Badge tone="info">sintetis</Badge> : null}
            {loading ? null : badge}
          </>
        }
      />

      {loading ? (
        <div className="grid gap-4 p-5 sm:grid-cols-2">
          {Array.from({ length: 6 }).map((_, indeks) => (
            <div key={indeks}>
              <Skeleton className="h-3 w-20" />
              <Skeleton className="mt-2 h-4 w-32" />
            </div>
          ))}
        </div>
      ) : error ? (
        <ErrorState error={error} onRetry={onRetry} judul="Informasi model gagal dimuat" />
      ) : !model?.tersedia ? (
        <div className="p-5">
          <div className="flex gap-3 rounded-xl border border-amber-200 bg-amber-50 p-4 text-amber-900 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-200">
            <IkonPeringatan className="mt-0.5 h-5 w-5 shrink-0" />
            <div>
              <p className="text-sm font-semibold">Metadata model belum tersedia</p>
              <p className="mt-1 text-xs leading-relaxed">
                {model?.catatan ||
                  "Container mlartifacts belum berisi file JSON/CSV dengan metrik atau metadata model."}
              </p>
              <p className="mt-2">
                <Badge tone="peringatan">Perlu dilengkapi</Badge>
              </p>
            </div>
          </div>
        </div>
      ) : (
        <div className="p-5">
          <dl className="grid gap-x-6 gap-y-4 sm:grid-cols-2">
            <Field label="Algoritma">{model.algoritma || "Tidak tersedia"}</Field>
            <Field label="Versi">{model.versi || "Tidak tersedia"}</Field>
            <Field label="Tanggal pelatihan">{tampilTanggal(model.tanggal_training)}</Field>
            <Field label="Periode data latih">
              {model.periode_latih?.mulai || model.periode_latih?.selesai
                ? `${model.periode_latih?.mulai || "?"} – ${model.periode_latih?.selesai || "?"}`
                : "Tidak tersedia"}
            </Field>
            {model.run_id ? <Field label="Run ID">{model.run_id}</Field> : null}
            <Field label="Konfigurasi">
              {[
                model.n_features ? `${model.n_features} fitur` : null,
                model.window ? `window ${model.window}` : null,
                model.horizons ? `${model.horizons} horizon` : null,
              ]
                .filter(Boolean)
                .join(" · ") || "Tidak tersedia"}
            </Field>

            <div className="sm:col-span-2">
              <dt className="label-kecil">Fitur yang dipakai</dt>
              <dd className="mt-1.5">
                {model.fitur && model.fitur.length > 0 ? (
                  <>
                    <div className="flex flex-wrap gap-1.5">
                      {model.fitur.slice(0, 18).map((fitur) => (
                        <span
                          key={fitur}
                          className="rounded-md bg-slate-100 px-2 py-0.5 font-mono text-[11px] text-slate-600 dark:bg-slate-800 dark:text-slate-300"
                        >
                          {fitur}
                        </span>
                      ))}
                    </div>
                    {model.fitur.length > 18 ? (
                      <details className="mt-2">
                        <summary className="cursor-pointer select-none text-[11px] font-medium text-brand-600 dark:text-brand-300">
                          + {model.fitur.length - 18} fitur lainnya
                        </summary>
                        <div className="mt-1.5 flex flex-wrap gap-1.5">
                          {model.fitur.slice(18).map((fitur) => (
                            <span
                              key={fitur}
                              className="rounded-md bg-slate-100 px-2 py-0.5 font-mono text-[11px] text-slate-600 dark:bg-slate-800 dark:text-slate-300"
                            >
                              {fitur}
                            </span>
                          ))}
                        </div>
                      </details>
                    ) : null}
                  </>
                ) : (
                  <span className="text-sm text-slate-500 dark:text-slate-400">Tidak tersedia</span>
                )}
              </dd>
            </div>

            <div className="sm:col-span-2">
              <dt className="label-kecil">Sumber metadata</dt>
              <dd className="mt-1 break-words font-mono text-[11px] text-slate-500 dark:text-slate-400">
                {model.sumber_file && model.sumber_file.length > 0
                  ? (Array.isArray(model.sumber_file) ? model.sumber_file : [model.sumber_file]).join(" · ")
                  : mode === "dummy"
                    ? "dummy://mlartifacts (sintetis)"
                    : "Tidak ada file metadata"}
              </dd>
            </div>
          </dl>

          {adaMetrik ? (
            <div className="mt-5 border-t border-slate-100 pt-4 dark:border-slate-800">
              <p className="label-kecil">Metrik dari artefak</p>
              <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-3">
                {[
                  ["MAE", metrik.mae, 2],
                  ["RMSE", metrik.rmse, 2],
                  ["MAPE", metrik.mape, 2],
                ].map(([label, nilai, desimal]) => (
                  <div
                    key={label}
                    className="rounded-lg bg-slate-50 px-3 py-2 dark:bg-slate-800/60"
                  >
                    <p className="text-[10px] uppercase tracking-wide text-slate-400">{label}</p>
                    <p className="tabular text-sm font-semibold text-slate-800 dark:text-slate-100">
                      {formatAngka(nilai, desimal)}
                    </p>
                  </div>
                ))}
              </div>
            </div>
          ) : null}

          {Object.keys(metrikModel).length > 0 ? (
            <div className="mt-5 border-t border-slate-100 pt-4 dark:border-slate-800">
              <p className="label-kecil">Metrik model (tabel metrics)</p>
              <div className="mt-2 flex flex-wrap gap-2">
                {Object.entries(metrikModel).map(([kunci, nilai]) => (
                  <div
                    key={kunci}
                    className="rounded-lg bg-slate-50 px-3 py-2 dark:bg-slate-800/60"
                  >
                    <p className="text-[10px] uppercase tracking-wide text-slate-400">
                      {LABEL_METRIK[kunci] || kunci}
                    </p>
                    <p className="tabular text-sm font-semibold text-slate-800 dark:text-slate-100">
                      {formatAngka(nilai, 4)}
                    </p>
                  </div>
                ))}
              </div>
            </div>
          ) : null}

          {model.catatan ? (
            <p className="mt-4 rounded-lg bg-amber-50 px-3 py-2 text-[11px] leading-relaxed text-amber-800 dark:bg-amber-500/10 dark:text-amber-200">
              {model.catatan}
            </p>
          ) : null}
        </div>
      )}
    </Kartu>
  );
}
