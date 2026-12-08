import { formatAngka, formatTanggal, formatTanggalPanjang } from "../lib/format";
import { IkonAktivitas, IkonGrafik, IkonJam, IkonPelindung } from "./icons";
import { Badge, EmptyState, ErrorState, Kartu, Skeleton } from "./ui";

function Tile({ label, nilai, satuan, sub, badge, catatan, ikon: Ikon, loading }) {
  if (loading) {
    return (
      <Kartu className="p-5">
        <Skeleton className="h-3 w-28" />
        <Skeleton className="mt-4 h-8 w-36" />
        <Skeleton className="mt-3 h-3 w-32" />
      </Kartu>
    );
  }

  return (
    <Kartu className="p-5">
      <div className="flex items-start justify-between gap-2">
        <p className="label-kecil">{label}</p>
        <span className="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-slate-100 text-slate-400 dark:bg-slate-800 dark:text-slate-500">
          <Ikon className="h-4 w-4" />
        </span>
      </div>
      <p className="tabular mt-3 text-2xl font-semibold tracking-tight text-slate-900 dark:text-white sm:text-[28px]">
        {nilai}
        {satuan ? (
          <span className="ml-1 text-sm font-medium text-slate-400 dark:text-slate-500">{satuan}</span>
        ) : null}
      </p>
      <div className="mt-2 flex min-h-[20px] items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
        {badge}
        <span className="truncate">{sub}</span>
      </div>
      {catatan ? (
        <p className="mt-1 text-[10px] leading-relaxed text-slate-400 dark:text-slate-500">{catatan}</p>
      ) : null}
    </Kartu>
  );
}

export default function VolatilitasCards({ ringkasan, loading, error, onRetry }) {
  if (loading && !ringkasan) {
    return (
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {Array.from({ length: 4 }).map((_, indeks) => (
          <Tile key={indeks} loading />
        ))}
      </div>
    );
  }

  if (error) {
    return (
      <Kartu>
        <ErrorState error={error} onRetry={onRetry} judul="Ringkasan volatilitas gagal dimuat" />
      </Kartu>
    );
  }

  if (!ringkasan || !ringkasan.tersedia) {
    return (
      <Kartu>
        <EmptyState
          judul="Prediksi volatilitas belum tersedia"
          deskripsi="Tabel predictions/vol_eval di Gold belum berisi varians atau proyeksi volatilitas."
        />
      </Kartu>
    );
  }

  const regime = ringkasan.regime ? String(ringkasan.regime).toUpperCase() : null;
  const regimeTinggi = regime === "HIGH";
  const realisasi = ringkasan.realisasi_terakhir;
  const probHigh =
    ringkasan.prob_high != null ? `${formatAngka(Number(ringkasan.prob_high) * 100, 1)}%` : "—";
  const qlikeTest = ringkasan.qlike_test;

  return (
    <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
      <Tile
        label="Volatilitas H+1"
        nilai={formatAngka(ringkasan.sigma_h1_tahunan, 2)}
        satuan="% / tahun"
        ikon={IkonAktivitas}
        sub={
          ringkasan.tanggal_prediksi
            ? formatTanggal(ringkasan.tanggal_prediksi)
            : "Tanggal prediksi belum tersedia"
        }
        badge={<Badge tone="info">Sigma</Badge>}
        catatan={
          ringkasan.sigma_h1_harian != null
            ? `Setara sigma harian ${formatAngka(ringkasan.sigma_h1_harian, 2)}%`
            : null
        }
      />

      <Tile
        label="Varians H+1"
        nilai={formatAngka(ringkasan.varians_h1, 4)}
        satuan="%²"
        ikon={IkonGrafik}
        sub={ringkasan.model ? `Model ${String(ringkasan.model).toUpperCase()}` : "Model volatilitas"}
        badge={<Badge tone="netral">Harian</Badge>}
        catatan={
          realisasi
            ? `Realisasi ${formatTanggal(realisasi.tanggal)}: ${formatAngka(realisasi.varians, 4)}%²`
            : null
        }
      />

      <Tile
        label="QLIKE (test)"
        nilai={formatAngka(qlikeTest, 4)}
        ikon={IkonJam}
        sub={
          ringkasan.qlike_val != null
            ? `Validasi ${formatAngka(ringkasan.qlike_val, 4)}`
            : "Validasi belum tersedia"
        }
        badge={<Badge tone="netral">Lebih kecil lebih baik</Badge>}
        catatan={
          ringkasan.persistence != null
            ? `Persistensi ${formatAngka(ringkasan.persistence, 2)}`
            : null
        }
      />

      <Tile
        label="Regime Risiko"
        nilai={regime || "—"}
        ikon={IkonPelindung}
        sub={`Prob. HIGH ${probHigh}`}
        badge={
          <Badge tone={regimeTinggi ? "galat" : "sukses"}>
            {regimeTinggi ? "Risiko tinggi" : "Normal"}
          </Badge>
        }
        catatan={
          ringkasan.tanggal_prediksi
            ? `Proyeksi ${formatTanggalPanjang(ringkasan.tanggal_prediksi)}`
            : null
        }
      />
    </div>
  );
}
