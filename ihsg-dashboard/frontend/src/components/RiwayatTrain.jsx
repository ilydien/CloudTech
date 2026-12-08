import { formatAngka, formatTanggal } from "../lib/format";
import { IkonJam } from "./icons";
import { Badge, EmptyState, ErrorState, Kartu, KartuHeader, Skeleton } from "./ui";

const TONE = { ok: "sukses", failed: "galat", error: "galat", running: "info" };
const LABEL_STATUS = { ok: "berhasil", failed: "gagal", error: "gagal", running: "berjalan" };
const URUTAN_STAGE = { train: 0, predict: 1, silver: 2 };
const LABEL_STAGE = { train: "Latih", predict: "Prediksi", silver: "Silver" };

export default function RiwayatTrain({ runs, loading, error, onRetry }) {
  const data = [...(runs || [])].sort((a, b) => {
    const asOf = String(b.as_of || "").localeCompare(String(a.as_of || ""));
    if (asOf !== 0) return asOf;
    return (URUTAN_STAGE[a.stage] ?? 9) - (URUTAN_STAGE[b.stage] ?? 9);
  });

  return (
    <Kartu className="h-full">
      <KartuHeader
        judul="Riwayat Pelatihan"
        deskripsi="Catatan tahap pipeline per partisi as_of"
        ikon={IkonJam}
        aksi={<Badge tone="netral">{data.length} catatan</Badge>}
      />

      {loading && data.length === 0 ? (
        <div className="space-y-3 p-5">
          {Array.from({ length: 4 }).map((_, indeks) => (
            <Skeleton key={indeks} className="h-5 w-full" />
          ))}
        </div>
      ) : error ? (
        <ErrorState error={error} onRetry={onRetry} judul="Riwayat training gagal dimuat" />
      ) : data.length === 0 ? (
        <EmptyState
          judul="Belum ada riwayat"
          deskripsi="Tabel run_log belum berisi baris stage training/predict."
        />
      ) : (
        <>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[700px] border-collapse text-sm">
              <thead>
                <tr className="border-b border-slate-100 bg-slate-50/70 text-left dark:border-slate-800 dark:bg-slate-800/40">
                  {["Tanggal", "Tahap", "Status", "QLIKE val", "QLIKE test", "Durasi", "Run ID"].map(
                    (judul, indeks) => (
                      <th
                        key={judul}
                        className={`px-3 py-2.5 text-[10px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 ${
                          indeks >= 3 && indeks <= 5 ? "text-right" : ""
                        }`}
                      >
                        {judul}
                      </th>
                    )
                  )}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {data.map((item, indeks) => (
                  <tr
                    key={`${item.as_of}-${item.stage}-${item.run_id}-${indeks}`}
                    className="transition-colors hover:bg-slate-50 dark:hover:bg-slate-800/40"
                  >
                    <td className="whitespace-nowrap px-3 py-2.5 text-slate-700 dark:text-slate-200">
                      {formatTanggal(item.as_of)}
                    </td>
                    <td className="px-3 py-2.5">
                      <span className="inline-flex items-center gap-1">
                        <Badge tone="netral">
                          {(LABEL_STAGE[item.stage] || item.stage || "—").toUpperCase()}
                        </Badge>
                        {item.promoted ? <Badge tone="sukses">promoted</Badge> : null}
                      </span>
                    </td>
                    <td className="px-3 py-2.5">
                      <Badge tone={TONE[String(item.status || "").toLowerCase()] || "netral"}>
                        {LABEL_STATUS[String(item.status || "").toLowerCase()] || item.status || "—"}
                      </Badge>
                    </td>
                    <td className="tabular px-3 py-2.5 text-right text-slate-600 dark:text-slate-300">
                      {formatAngka(item.val_metric, 4)}
                    </td>
                    <td className="tabular px-3 py-2.5 text-right text-slate-600 dark:text-slate-300">
                      {formatAngka(item.test_metric, 4)}
                    </td>
                    <td className="tabular px-3 py-2.5 text-right text-slate-500 dark:text-slate-400">
                      {item.duration_s != null ? `${formatAngka(item.duration_s, 2)} s` : "—"}
                    </td>
                    <td className="max-w-[160px] truncate px-3 py-2.5 font-mono text-[11px] text-slate-500 dark:text-slate-400">
                      {item.run_id || "—"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="border-t border-slate-100 px-4 py-3 text-[10px] leading-relaxed text-slate-400 dark:border-slate-800 dark:text-slate-500">
            Tabel run_log dibaca dari seluruh partisi as_of yang tersedia. Status promosi berasal
            dari run_log; model aktif ditentukan oleh tabel champion.
          </p>
        </>
      )}
    </Kartu>
  );
}
