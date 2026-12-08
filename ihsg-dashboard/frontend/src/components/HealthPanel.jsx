import { formatAngka, formatTanggalJam } from "../lib/format";
import { useRefresh } from "../lib/refresh";
import { IkonAktivitas, IkonAwan, IkonBasisData, IkonSegarkan } from "./icons";
import { Badge, ErrorState, Kartu, KartuHeader, Skeleton } from "./ui";

function Tile({ label, nilai, sub, ikon: Ikon, badge }) {
  return (
    <div className="rounded-xl border border-slate-100 bg-slate-50/70 p-4 dark:border-slate-800 dark:bg-slate-800/40">
      <div className="flex items-start justify-between gap-2">
        <p className="label-kecil">{label}</p>
        <span className="grid h-7 w-7 place-items-center rounded-md bg-white text-slate-400 shadow-sm dark:bg-slate-800 dark:text-slate-500">
          <Ikon className="h-3.5 w-3.5" />
        </span>
      </div>
      <p className="mt-2 flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-white">
        {nilai}
        {badge}
      </p>
      <p className="mt-1 line-clamp-2 text-[11px] leading-relaxed text-slate-500 dark:text-slate-400">
        {sub}
      </p>
    </div>
  );
}

export default function HealthPanel() {
  const { health, healthError, healthLoading, refresh, refreshing } = useRefresh();

  const sehat = health?.status === "ok";
  const storageOk = health?.storage?.status === "ok";

  return (
    <Kartu>
      <KartuHeader
        judul="Kesehatan Sistem"
        deskripsi="Status backend, penyimpanan, dan kesegaran data"
        ikon={IkonAktivitas}
        aksi={
          <>
            <Badge tone={health ? (sehat ? "sukses" : "peringatan") : "netral"}>
              {healthLoading && !health ? "memeriksa" : sehat ? "normal" : "terganggu"}
            </Badge>
            <button type="button" className="tombol px-2.5" onClick={refresh} disabled={refreshing}>
              <IkonSegarkan className={refreshing ? "h-4 w-4 animate-spin" : "h-4 w-4"} />
              <span className="hidden sm:inline">Periksa</span>
            </button>
          </>
        }
      />

      {healthError && !health ? (
        <ErrorState error={healthError} onRetry={refresh} judul="Status sistem tidak terbaca" />
      ) : healthLoading && !health ? (
        <div className="grid gap-3 p-5 sm:grid-cols-3">
          {Array.from({ length: 3 }).map((_, indeks) => (
            <div key={indeks} className="rounded-xl bg-slate-50 p-4 dark:bg-slate-800/40">
              <Skeleton className="h-3 w-16" />
              <Skeleton className="mt-3 h-5 w-24" />
              <Skeleton className="mt-2 h-3 w-32" />
            </div>
          ))}
        </div>
      ) : (
        <div className="grid gap-3 p-5 sm:grid-cols-3">
          <Tile
            label="Backend"
            nilai={health?.status ? "Aktif" : "Tidak diketahui"}
            sub={`FastAPI v${health?.versi || "—"} · ${formatTanggalJam(health?.waktu_server)}`}
            ikon={IkonAktivitas}
            badge={<Badge tone={sehat ? "sukses" : "peringatan"}>{sehat ? "aktif" : "terganggu"}</Badge>}
          />
          <Tile
            label="Penyimpanan"
            nilai={health?.mode === "azure" ? "Azure Blob Storage" : "Data sintetis"}
            sub={health?.storage?.pesan || "Status koneksi belum tersedia."}
            ikon={IkonAwan}
            badge={<Badge tone={storageOk ? "sukses" : "galat"}>{storageOk ? "terhubung" : "gagal"}</Badge>}
          />
          <Tile
            label="Data Gold"
            nilai={formatTanggalJam(health?.data?.terakhir_diperbarui)}
            sub={`${formatAngka(health?.data?.jumlah_baris, 0)} baris · cache ${health?.cache_ttl_detik ?? "—"} dtk`}
            ikon={IkonBasisData}
            badge={
              health?.data?.status === "ok" ? (
                <Badge tone="sukses">siap</Badge>
              ) : (
                <Badge tone="galat">kosong</Badge>
              )
            }
          />
        </div>
      )}
    </Kartu>
  );
}
