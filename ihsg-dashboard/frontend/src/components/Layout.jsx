import { useState } from "react";
import { NavLink, useLocation } from "react-router-dom";
import { formatTanggalJam } from "../lib/format";
import { useRefresh } from "../lib/refresh";
import { useTheme } from "../lib/theme";
import {
  IkonAktivitas,
  IkonBulan,
  IkonLapisan,
  IkonMenu,
  IkonMatahari,
  IkonSegarkan,
  IkonTutup,
} from "./icons";

const MENU = [
  {
    ke: "/",
    label: "Prediksi Volatilitas",
    deskripsi: "Varians, regime, akurasi",
    ikon: IkonAktivitas,
    judul: "Prediksi Volatilitas IHSG",
    sub: "Varians harian, regime risiko, dan evaluasi model volatilitas",
  },
  {
    ke: "/sistem",
    label: "Informasi Sistem",
    deskripsi: "Arsitektur, model, evaluasi",
    ikon: IkonLapisan,
    judul: "Informasi Sistem",
    sub: "Arsitektur data, status pipeline, model, dan hasil evaluasi",
  },
];

function Logo() {
  return (
    <span className="grid h-10 w-10 place-items-center rounded-xl bg-gradient-to-br from-brand-500 to-brand-800 text-white shadow-lg shadow-brand-600/25">
      <svg viewBox="0 0 32 32" className="h-6 w-6" fill="none" aria-hidden="true">
        <path d="M8 20v-6M8 24v-2M8 12V10" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
        <rect x="5.5" y="12" width="5" height="8" rx="1.2" fill="currentColor" opacity="0.95" />
        <path d="M16 24v-9M16 11V8" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
        <rect x="13.5" y="11" width="5" height="13" rx="1.2" fill="currentColor" opacity="0.7" />
        <path d="M24 18v-4M24 25v-3M24 14v-3" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
        <rect x="21.5" y="14" width="5" height="11" rx="1.2" fill="currentColor" />
      </svg>
    </span>
  );
}

function KartuMode() {
  const { health, healthError, healthLoading } = useRefresh();
  const mode = health?.mode || (healthLoading ? "memuat" : "tidak diketahui");
  const status = health?.status || (healthError ? "error" : "memuat");
  const warna =
    status === "ok"
      ? "bg-emerald-500"
      : status === "error"
        ? "bg-rose-500"
        : "bg-amber-500";
  const labelStatus =
    status === "ok" ? "Terhubung" : status === "error" ? "Bermasalah" : "Memuat";

  return (
    <div className="rounded-xl border border-slate-200 bg-slate-50/80 px-3 py-3 dark:border-slate-800 dark:bg-slate-800/50">
      <div className="flex items-center justify-between">
        <p className="label-kecil">Sumber data</p>
        <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-slate-500 dark:text-slate-400">
          <span className={`h-1.5 w-1.5 rounded-full ${warna}`} />
          {labelStatus}
        </span>
      </div>
      <p className="mt-1.5 text-sm font-semibold capitalize text-slate-800 dark:text-slate-100">
        {mode === "azure" ? "Azure Blob (Gold)" : mode === "dummy" ? "Data sintetis" : mode}
      </p>
      <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
        {health?.data?.terakhir_diperbarui
          ? `Data: ${formatTanggalJam(health.data.terakhir_diperbarui)}`
          : "Menunggu data…"}
      </p>
    </div>
  );
}

function TombolTema({ ringkas = false }) {
  const { theme, toggle } = useTheme();
  const gelap = theme === "dark";
  const label = gelap ? "Mode terang" : "Mode gelap";
  return (
    <button
      type="button"
      onClick={toggle}
      className={ringkas ? "tombol px-2.5" : "tombol w-full justify-start"}
      title={label}
      aria-label={label}
    >
      {gelap ? <IkonMatahari className="h-4 w-4" /> : <IkonBulan className="h-4 w-4" />}
      {ringkas ? null : <span>{label}</span>}
    </button>
  );
}

function Sidebar({ terbuka, tutup }) {
  return (
    <aside
      className={`fixed inset-y-0 left-0 z-50 flex w-72 flex-col border-r border-slate-200 bg-white px-4 py-5 transition-transform duration-200 dark:border-slate-800 dark:bg-slate-900 lg:translate-x-0 ${
        terbuka ? "translate-x-0" : "-translate-x-full"
      }`}
      aria-label="Navigasi utama"
    >
      <div className="flex items-center justify-between">
        <NavLink to="/" onClick={tutup} className="flex items-center gap-3">
          <Logo />
          <span>
            <span className="block text-sm font-bold tracking-tight text-slate-900 dark:text-white">
              IHSG Insight
            </span>
            <span className="block text-[11px] text-slate-500 dark:text-slate-400">
              Volatilitas dan pipeline
            </span>
          </span>
        </NavLink>
        <button
          type="button"
          onClick={tutup}
          className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 lg:hidden"
          aria-label="Tutup menu"
        >
          <IkonTutup />
        </button>
      </div>

      <p className="label-kecil mt-8 px-2">Menu</p>
      <nav className="mt-2 space-y-1">
        {MENU.map((item) => (
          <NavLink
            key={item.ke}
            to={item.ke}
            end={item.ke === "/"}
            onClick={tutup}
            className={({ isActive }) =>
              `tautan-nav ${
                isActive
                  ? "bg-brand-50 text-brand-700 dark:bg-brand-500/10 dark:text-brand-300"
                  : "text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
              }`
            }
          >
            {({ isActive }) => (
              <>
                <span
                  className={`grid h-9 w-9 shrink-0 place-items-center rounded-lg ${
                    isActive
                      ? "bg-white text-brand-600 shadow-sm dark:bg-brand-500/15 dark:text-brand-300"
                      : "bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-400"
                  }`}
                >
                  <item.ikon className="h-4 w-4" />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate">{item.label}</span>
                  <span className="block truncate text-[11px] font-normal text-slate-400 dark:text-slate-500">
                    {item.deskripsi}
                  </span>
                </span>
              </>
            )}
          </NavLink>
        ))}
      </nav>

      <div className="mt-auto space-y-3 pt-6">
        <KartuMode />
        <TombolTema />
        <p className="px-1 text-[10px] text-slate-400 dark:text-slate-500">
          v1.0.0 · Teknologi Cloud
        </p>
      </div>
    </aside>
  );
}

function Header({ bukaMenu }) {
  const lokasi = useLocation();
  const { health, refresh, refreshing } = useRefresh();
  const halaman = MENU.find((item) => item.ke === lokasi.pathname);
  const judul = halaman?.judul || "Dashboard Volatilitas IHSG";
  const sub = halaman?.sub || "Prediksi volatilitas Indeks Harga Saham Gabungan";
  const diperbarui = health?.data?.terakhir_diperbarui || health?.waktu_server;
  const sehat = health?.status === "ok";

  return (
    <header className="sticky top-0 z-30 border-b border-slate-200/70 bg-slate-50/85 backdrop-blur dark:border-slate-800 dark:bg-slate-950/85">
      <div className="mx-auto flex h-16 w-full max-w-7xl items-center gap-2 px-4 sm:gap-3 sm:px-6 lg:px-8">
        <button
          type="button"
          onClick={bukaMenu}
          className="tombol px-2 py-2 lg:hidden"
          aria-label="Buka menu"
        >
          <IkonMenu />
        </button>

        <div className="min-w-0 flex-1">
          <h1 className="truncate text-base font-semibold tracking-tight sm:text-lg">{judul}</h1>
          <p className="hidden truncate text-xs text-slate-500 dark:text-slate-400 sm:block">{sub}</p>
        </div>

        <div className="hidden items-center gap-2 rounded-full border border-slate-200 bg-white px-3 py-1.5 dark:border-slate-800 dark:bg-slate-900 md:flex">
          <span className="relative flex h-2 w-2">
            <span
              className={`absolute inline-flex h-full w-full rounded-full opacity-60 ${
                sehat ? "animate-ping bg-emerald-500" : "bg-amber-500"
              }`}
            />
            <span
              className={`relative inline-flex h-2 w-2 rounded-full ${
                sehat ? "bg-emerald-500" : "bg-amber-500"
              }`}
            />
          </span>
          <span className="text-[11px] text-slate-500 dark:text-slate-400">
            {diperbarui ? `Diperbarui ${formatTanggalJam(diperbarui)}` : "Menunggu data"}
          </span>
        </div>

        <button
          type="button"
          onClick={refresh}
          disabled={refreshing}
          className="tombol px-2.5"
          title="Muat ulang data dari sumber"
        >
          <IkonSegarkan className={refreshing ? "h-4 w-4 animate-spin" : "h-4 w-4"} />
          <span className="hidden sm:inline">{refreshing ? "Memuat…" : "Muat ulang"}</span>
        </button>

        <TombolTema ringkas />
      </div>
    </header>
  );
}

export default function Layout({ children }) {
  const [terbuka, setTerbuka] = useState(false);
  const { pesan, tutupPesan } = useRefresh();

  return (
    <div className="min-h-screen">
      {terbuka ? (
        <div
          className="fixed inset-0 z-40 bg-slate-950/50 backdrop-blur-sm lg:hidden"
          onClick={() => setTerbuka(false)}
          aria-hidden="true"
        />
      ) : null}

      <Sidebar terbuka={terbuka} tutup={() => setTerbuka(false)} />

      <div className="lg:pl-72">
        <Header bukaMenu={() => setTerbuka(true)} />
        <main className="mx-auto w-full max-w-7xl px-4 py-6 sm:px-6 lg:px-8">
          {children}
        </main>
        <footer className="mx-auto w-full max-w-7xl px-4 pb-8 text-[11px] text-slate-400 sm:px-6 lg:px-8 dark:text-slate-500">
          Dashboard prediksi volatilitas IHSG · Membaca layer Gold dari Azure Blob Storage · Bukan
          merupakan nasihat investasi.
        </footer>
      </div>

      {pesan ? (
        <div
          role="status"
          className={`fixed bottom-4 right-4 z-[60] flex max-w-sm items-start gap-3 rounded-xl border px-4 py-3 text-sm shadow-lg ${
            pesan.tipe === "galat"
              ? "border-rose-200 bg-rose-50 text-rose-800 dark:border-rose-500/30 dark:bg-rose-950/80 dark:text-rose-200"
              : "border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-500/30 dark:bg-emerald-950/80 dark:text-emerald-200"
          }`}
        >
          <p className="flex-1">{pesan.teks}</p>
          <button
            type="button"
            onClick={tutupPesan}
            className="rounded p-0.5 opacity-60 hover:opacity-100"
            aria-label="Tutup notifikasi"
          >
            <IkonTutup className="h-3.5 w-3.5" />
          </button>
        </div>
      ) : null}
    </div>
  );
}
