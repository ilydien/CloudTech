import { formatAngka } from "../lib/format";
import { IkonCentang, IkonPeringatan } from "./icons";
import { Badge, EmptyState, ErrorState, Kartu, KartuHeader, Skeleton } from "./ui";

export default function DataQuality({ rows, loading, error, onRetry }) {
  const data = rows || [];

  return (
    <Kartu className="flex h-full flex-col">
      <KartuHeader
        judul="Kualitas Data"
        deskripsi="Hasil pemeriksaan pipeline di layer Gold"
        ikon={IkonCentang}
        aksi={
          data.length ? (
            <Badge tone={data.every((item) => item.passed) ? "sukses" : "peringatan"}>
              {data.filter((item) => item.passed).length}/{data.length} lulus
            </Badge>
          ) : null
        }
      />

      {loading && data.length === 0 ? (
        <div className="space-y-3 p-5">
          {Array.from({ length: 3 }).map((_, indeks) => (
            <Skeleton key={indeks} className="h-5 w-full" />
          ))}
        </div>
      ) : error ? (
        <ErrorState error={error} onRetry={onRetry} judul="Data quality gagal dimuat" />
      ) : data.length === 0 ? (
        <EmptyState
          judul="Belum ada pemeriksaan"
          deskripsi="Tabel _dq belum berisi hasil data quality."
        />
      ) : (
        <div className="flex flex-1 flex-col">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[480px] border-collapse text-[11px]">
              <thead>
                <tr className="border-b border-slate-100 bg-slate-50/70 text-left dark:border-slate-800 dark:bg-slate-800/40">
                  {["Pemeriksaan", "Tingkat", "Status", "Gagal/Total", "Detail"].map((judul, indeks) => (
                    <th
                      key={judul}
                      className={`px-4 py-2 text-[10px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 ${
                        indeks === 3 ? "text-right" : ""
                      }`}
                    >
                      {judul}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {data.map((item, indeks) => (
                  <tr key={`${item.check_name}-${indeks}`}>
                    <td className="px-4 py-2 font-medium text-slate-700 dark:text-slate-200">
                      <span className="inline-flex items-center gap-1.5">
                        {item.passed ? (
                          <IkonCentang className="h-3.5 w-3.5 text-emerald-500" />
                        ) : (
                          <IkonPeringatan className="h-3.5 w-3.5 text-amber-500" />
                        )}
                        {item.check_name}
                      </span>
                    </td>
                    <td className="px-4 py-2">
                      <Badge tone={item.severity === "hard" ? "peringatan" : "info"}>
                        {item.severity === "hard"
                          ? "Kritis"
                          : item.severity === "soft"
                            ? "Peringatan"
                            : item.severity}
                      </Badge>
                    </td>
                    <td className="px-4 py-2">
                      <Badge tone={item.passed ? "sukses" : "galat"}>
                        {item.passed ? "lulus" : "gagal"}
                      </Badge>
                    </td>
                    <td className="tabular px-4 py-2 text-right text-slate-600 dark:text-slate-300">
                      {formatAngka(item.failed_count, 0)} / {formatAngka(item.total_count, 0)}
                    </td>
                    <td className="max-w-[180px] truncate px-4 py-2 text-[10px] text-slate-400">
                      {item.details || "—"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </Kartu>
  );
}
