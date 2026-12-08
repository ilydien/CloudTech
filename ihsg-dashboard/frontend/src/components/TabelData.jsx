import { formatAngka, formatPoin, formatTanggal } from "../lib/format";
import { IkonDokumen, IkonKanan, IkonKiri, IkonUnduh } from "./icons";
import { Badge, EmptyState, ErrorState, Kartu, KartuHeader, Skeleton } from "./ui";

function Selisih({ nilai, desimal = 4 }) {
  if (nilai == null) {
    return <span className="text-slate-400">—</span>;
  }
  const positif = nilai > 0;
  const negatif = nilai < 0;
  return (
    <span
      className={`tabular inline-flex items-center rounded-md px-1.5 py-0.5 font-medium ${
        positif
          ? "bg-emerald-50 text-emerald-700 dark:bg-emerald-500/10 dark:text-emerald-300"
          : negatif
            ? "bg-rose-50 text-rose-700 dark:bg-rose-500/10 dark:text-rose-300"
            : "text-slate-500 dark:text-slate-400"
      }`}
    >
      {positif ? "+" : ""}
      {formatAngka(nilai, desimal)}
    </span>
  );
}

export default function TabelData({
  tabel,
  loading,
  error,
  onRetry,
  onHalaman,
  jenis = "harga",
  onJenis,
}) {
  const varian = jenis === "volatilitas";
  const baris = tabel?.baris || [];
  const halaman = tabel?.halaman || 1;
  const totalHalaman = tabel?.total_halaman || 1;
  const total = tabel?.total || 0;
  const ukuran = tabel?.ukuran || 10;
  const mulai = total === 0 ? 0 : (halaman - 1) * ukuran + 1;
  const akhir = Math.min(halaman * ukuran, total);

  const judul = varian ? "Evaluasi Volatilitas" : "Riwayat Harga";
  const deskripsi = varian
    ? "Perbandingan varians aktual dan prediksi model"
    : "Harga penutupan harian IHSG";
  const kolom = varian
    ? ["Tanggal", "Varians Aktual", "Varians Prediksi", "Selisih"]
    : ["Tanggal", "Aktual", "Prediksi", "Selisih"];

  const angka = (nilai) => (varian ? formatAngka(nilai, 4) : formatPoin(nilai));

  return (
    <Kartu>
      <KartuHeader
        judul={judul}
        deskripsi={deskripsi}
        ikon={IkonDokumen}
        aksi={
          <>
            {onJenis ? (
              <div className="inline-flex rounded-lg bg-slate-100 p-1 dark:bg-slate-800">
                {[
                  { id: "volatilitas", label: "Volatilitas" },
                  { id: "harga", label: "Harga" },
                ].map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => onJenis(item.id)}
                    aria-pressed={jenis === item.id}
                    className={`rounded-md px-2.5 py-1 text-[11px] font-semibold transition ${
                      jenis === item.id
                        ? "bg-white text-slate-900 shadow-sm dark:bg-slate-700 dark:text-white"
                        : "text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200"
                    }`}
                  >
                    {item.label}
                  </button>
                ))}
              </div>
            ) : null}
            {tabel?.label ? (
              <Badge tone="netral" className="hidden sm:inline-flex">
                {tabel.label}
              </Badge>
            ) : null}
            <a className="tombol" href={`/api/prediksi/unduh?jenis=${jenis}`} download>
              <IkonUnduh className="h-4 w-4" />
              <span className="hidden sm:inline">Unduh CSV</span>
            </a>
          </>
        }
      />

      {loading && baris.length === 0 ? (
        <div className="space-y-3 px-5 py-5">
          {Array.from({ length: 8 }).map((_, indeks) => (
            <div key={indeks} className="grid grid-cols-4 gap-4">
              <Skeleton className="h-4 w-24" />
              <Skeleton className="h-4 w-full" />
              <Skeleton className="h-4 w-full" />
              <Skeleton className="h-4 w-20 justify-self-end" />
            </div>
          ))}
        </div>
      ) : error ? (
        <ErrorState error={error} onRetry={onRetry} judul="Tabel gagal dimuat" />
      ) : total === 0 ? (
        <EmptyState
          judul="Belum ada baris data"
          deskripsi={
            varian
              ? "Tabel evaluasi varians belum tersedia di Gold."
              : "Data harga belum berisi baris yang bisa ditampilkan."
          }
        />
      ) : (
        <>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[560px] border-collapse text-sm">
              <thead>
                <tr className="border-b border-slate-100 bg-slate-50/70 text-left dark:border-slate-800 dark:bg-slate-800/40">
                  {kolom.map((judulKolom, indeks) => (
                    <th
                      key={judulKolom}
                      className={`px-5 py-2.5 text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 ${
                        indeks === 0 ? "" : "text-right"
                      }`}
                    >
                      {judulKolom}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {baris.map((item) => (
                  <tr
                    key={item.tanggal}
                    className="transition-colors hover:bg-slate-50 dark:hover:bg-slate-800/40"
                  >
                    <td className="whitespace-nowrap px-5 py-2.5 font-medium text-slate-700 dark:text-slate-200">
                      {formatTanggal(item.tanggal)}
                    </td>
                    <td className="tabular px-5 py-2.5 text-right text-slate-700 dark:text-slate-200">
                      {angka(item.aktual)}
                    </td>
                    <td className="tabular px-5 py-2.5 text-right text-slate-600 dark:text-slate-300">
                      {angka(item.prediksi)}
                    </td>
                    <td className="px-5 py-2.5 text-right">
                      <Selisih nilai={item.selisih} desimal={varian ? 4 : 2} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="flex flex-col items-start justify-between gap-3 border-t border-slate-100 px-5 py-3 text-xs text-slate-500 dark:border-slate-800 dark:text-slate-400 sm:flex-row sm:items-center">
            <p>
              Menampilkan {formatAngka(mulai, 0)}–{formatAngka(akhir, 0)} dari{" "}
              {formatAngka(total, 0)} baris
            </p>
            <div className="flex items-center gap-2">
              <button
                type="button"
                className="tombol px-2 py-1.5"
                onClick={() => onHalaman(halaman - 1)}
                disabled={halaman <= 1}
                aria-label="Halaman sebelumnya"
              >
                <IkonKiri />
              </button>
              <span className="min-w-[72px] text-center text-[11px] font-medium">
                {halaman} / {totalHalaman}
              </span>
              <button
                type="button"
                className="tombol px-2 py-1.5"
                onClick={() => onHalaman(halaman + 1)}
                disabled={halaman >= totalHalaman}
                aria-label="Halaman berikutnya"
              >
                <IkonKanan />
              </button>
            </div>
          </div>
        </>
      )}
    </Kartu>
  );
}
