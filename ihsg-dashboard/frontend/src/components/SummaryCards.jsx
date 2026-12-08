import { arahAngka, formatAngka, formatPersen, formatPoin, formatTanggal, formatTanggalPanjang } from "../lib/format";
import { IkonAktivitas, IkonGrafik, IkonJam, IkonNaik, IkonTurun } from "./icons";
import { Badge, EmptyState, ErrorState, Kartu, Skeleton } from "./ui";

function Tile({ label, nilai, sub, badge, catatan, ikon: Ikon, nada = "netral", loading }) {
  if (loading) {
    return (
      <Kartu className="p-5">
        <Skeleton className="h-3 w-28" />
        <Skeleton className="mt-4 h-8 w-40" />
        <Skeleton className="mt-3 h-3 w-32" />
      </Kartu>
    );
  }

  const warna =
    nada === "naik"
      ? "text-emerald-600 dark:text-emerald-400"
      : nada === "turun"
        ? "text-rose-600 dark:text-rose-400"
        : "text-slate-900 dark:text-white";

  return (
    <Kartu className="p-5">
      <div className="flex items-start justify-between gap-2">
        <p className="label-kecil">{label}</p>
        <span className="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-slate-100 text-slate-400 dark:bg-slate-800 dark:text-slate-500">
          <Ikon className="h-4 w-4" />
        </span>
      </div>
      <p className={`tabular mt-3 text-2xl font-semibold tracking-tight sm:text-[28px] ${warna}`}>
        {nilai}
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

export default function SummaryCards({ ringkasan, loading, error, onRetry }) {
  if (loading) {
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
        <ErrorState error={error} onRetry={onRetry} judul="Ringkasan gagal dimuat" />
      </Kartu>
    );
  }

  if (!ringkasan) {
    return (
      <Kartu>
        <EmptyState
          judul="Belum ada ringkasan"
          deskripsi="Data Gold belum memiliki baris harga penutupan yang bisa diringkas."
        />
      </Kartu>
    );
  }

  const arah = arahAngka(ringkasan.perubahan_persen);
  const arahHarian = arahAngka(ringkasan.perubahan_harian_persen);
  const ikonArah = arah === "naik" ? IkonNaik : arah === "turun" ? IkonTurun : IkonAktivitas;

  return (
    <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
      <Tile
        label="Harga Penutupan Terakhir"
        nilai={formatPoin(ringkasan.harga_terakhir)}
        sub={formatTanggalPanjang(ringkasan.tanggal_terakhir)}
        ikon={IkonGrafik}
        badge={
          ringkasan.perubahan_harian_persen != null ? (
            <Badge tone={arahHarian === "naik" ? "sukses" : arahHarian === "turun" ? "galat" : "netral"}>
              {formatPersen(ringkasan.perubahan_harian_persen)}
            </Badge>
          ) : null
        }
      />

      <Tile
        label="Proyeksi Berikutnya"
        nilai={formatPoin(ringkasan.prediksi_berikutnya)}
        sub={ringkasan.tanggal_prediksi ? formatTanggal(ringkasan.tanggal_prediksi) : "Proyeksi belum tersedia"}
        ikon={IkonAktivitas}
        badge={
          <span className="inline-flex gap-1">
            {ringkasan.prediksi_masa_depan ? (
              <Badge tone="info">Proyeksi</Badge>
            ) : ringkasan.prediksi_berikutnya != null ? (
              <Badge tone="netral">Backtest</Badge>
            ) : null}
            {ringkasan.regime ? <Badge tone="netral">{ringkasan.regime}</Badge> : null}
          </span>
        }
        catatan={
          ringkasan.bawah != null && ringkasan.atas != null
            ? `Band ${formatPoin(ringkasan.bawah)} – ${formatPoin(ringkasan.atas)}`
            : ringkasan.model_forecast
              ? `Model ${String(ringkasan.model_forecast).toUpperCase()}${ringkasan.horizon_forecast ? ` · ${ringkasan.horizon_forecast} horizon` : ""}`
              : null
        }
      />

      <Tile
        label="Perubahan"
        nilai={formatPersen(ringkasan.perubahan_persen)}
        sub={`${formatPoin(ringkasan.perubahan_poin)} poin dari harga terakhir`}
        ikon={ikonArah}
        nada={arah}
        badge={
          <Badge tone={arah === "naik" ? "sukses" : arah === "turun" ? "galat" : "netral"}>
            {arah === "naik" ? "Naik" : arah === "turun" ? "Turun" : "Datar"}
          </Badge>
        }
      />

      <Tile
        label="Tanggal Data Terakhir"
        nilai={formatTanggal(ringkasan.tanggal_terakhir)}
        sub={`${formatAngka(ringkasan.jumlah_observasi, 0)} observasi aktual`}
        ikon={IkonJam}
        badge={<Badge tone="netral">Gold</Badge>}
      />
    </div>
  );
}
