import { Link } from "react-router-dom";
import { IkonInfo } from "../components/icons";

export default function TidakDitemukan() {
  return (
    <div className="kartu mx-auto max-w-lg px-6 py-12 text-center">
      <span className="mx-auto grid h-12 w-12 place-items-center rounded-full bg-slate-100 text-slate-400 dark:bg-slate-800 dark:text-slate-500">
        <IkonInfo className="h-6 w-6" />
      </span>
      <p className="mt-4 text-3xl font-bold tracking-tight text-slate-900 dark:text-white">404</p>
      <p className="mt-1 text-sm font-medium text-slate-700 dark:text-slate-200">
        Halaman tidak ditemukan
      </p>
      <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
        Halaman yang Anda tuju tidak tersedia di dashboard ini.
      </p>
      <Link to="/" className="tombol-utama mt-6">
        Kembali ke Prediksi Volatilitas
      </Link>
    </div>
  );
}
