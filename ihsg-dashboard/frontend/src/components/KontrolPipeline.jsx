import { useCallback, useEffect, useState } from "react";
import { apiGet, apiKirim } from "../api/client";
import { useRefresh } from "../lib/refresh";
import {
  bacaToken,
  formatSisaDetik,
  hapusToken,
  simpanToken,
  statusToken,
} from "../lib/auth";
import { formatTanggalJam } from "../lib/format";
import { IkonAktivitas, IkonCpu, IkonPelindung, IkonTutup } from "./icons";
import { Badge, Kartu, KartuHeader, Skeleton } from "./ui";

const IKON_JENIS = {
  inferensi: IkonAktivitas,
  retrain: IkonCpu,
};

function nadaStatus(status) {
  const teks = String(status || "").toLowerCase();
  if (teks === "succeeded") return { tone: "sukses", label: "Sukses" };
  if (teks === "failed") return { tone: "galat", label: "Gagal" };
  if (["running", "processing", "pending", "starting"].includes(teks)) {
    return { tone: "peringatan", label: "Berjalan" };
  }
  return { tone: "netral", label: status || "Belum ada" };
}

function PanelJob({ job, sesiAktif, memproses, sibuk, onClick, pesan, konfirmasi, onKonfirmasi, onBatal }) {
  const Ikon = IKON_JENIS[job.jenis] || IkonAktivitas;
  const berjalan = job.berjalan;
  const terakhir = job.terakhir;
  const statusBadge = berjalan ? { tone: "peringatan", label: "Berjalan" } : nadaStatus(terakhir?.status);
  const sisa = job.sisa_cooldown || 0;
  const nonaktif = Boolean(memproses) || Boolean(berjalan) || Boolean(sibuk) || sisa > 0;
  const label = memproses === job.jenis
    ? "Mengirim perintah…"
    : berjalan
      ? "Sedang berjalan…"
      : sisa > 0
        ? `Tunggu ${sisa} detik`
        : sesiAktif
          ? job.jenis === "retrain"
            ? "Retrain sekarang"
            : "Jalankan inferensi"
          : "Masuk untuk menjalankan";

  return (
    <div className="flex flex-col rounded-xl border border-slate-200 bg-slate-50/60 p-4 dark:border-slate-800 dark:bg-slate-800/30">
      <div className="flex items-start justify-between gap-3">
        <div className="flex min-w-0 items-start gap-2.5">
          <span className="mt-0.5 grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-white text-slate-500 shadow-sm dark:bg-slate-800 dark:text-slate-400">
            <Ikon className="h-4 w-4" />
          </span>
          <div className="min-w-0">
            <p className="text-xs font-semibold text-slate-800 dark:text-slate-100">
              {job.jenis === "retrain" ? "Retrain + Champion" : "Inferensi Volatilitas"}
            </p>
            <p className="mt-0.5 text-[11px] leading-relaxed text-slate-500 dark:text-slate-400">
              {job.deskripsi}
            </p>
            <p className="mt-1 font-mono text-[10px] text-slate-400 dark:text-slate-500">{job.nama}</p>
          </div>
        </div>
        <Badge tone={statusBadge.tone}>{statusBadge.label}</Badge>
      </div>

      <div className="mt-3 min-h-[42px] rounded-lg bg-white/70 px-3 py-2 text-[11px] text-slate-500 dark:bg-slate-900/40 dark:text-slate-400">
        {berjalan ? (
          <p>
            Mulai {formatTanggalJam(berjalan.mulai)} · {berjalan.nama || "eksekusi baru"}
          </p>
        ) : terakhir ? (
          <>
            <p>
              Terakhir {formatTanggalJam(terakhir.mulai)}
              {terakhir.durasi_detik != null ? ` · ${terakhir.durasi_detik} detik` : ""}
            </p>
            <p className="truncate font-mono text-[10px] text-slate-400">{terakhir.nama}</p>
          </>
        ) : (
          <p>Belum ada eksekusi tercatat.</p>
        )}
        {job.galat ? <p className="mt-1 text-rose-600 dark:text-rose-400">{job.galat}</p> : null}
        {pesan ? (
          <p
            className={`mt-1 leading-relaxed ${
              pesan.tipe === "galat"
                ? "text-rose-600 dark:text-rose-400"
                : pesan.tipe === "sukses"
                  ? "text-emerald-600 dark:text-emerald-400"
                  : "text-slate-500 dark:text-slate-400"
            }`}
          >
            {pesan.teks}
          </p>
        ) : null}
      </div>

      {konfirmasi ? (
        <div className="mt-3 rounded-lg border border-amber-200 bg-amber-50/80 px-3 py-2 text-[11px] text-amber-900 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-200">
          <p>Retrain bisa mengganti champion yang dipakai inferensi berikutnya. Lanjutkan?</p>
          <div className="mt-2 flex gap-2">
            <button type="button" className="tombol px-2 py-1" onClick={onKonfirmasi}>
              Lanjutkan
            </button>
            <button type="button" className="tombol px-2 py-1" onClick={onBatal}>
              Batal
            </button>
          </div>
        </div>
      ) : null}

      <button
        type="button"
        className="tombol mt-3 w-full justify-center"
        onClick={onClick}
        disabled={nonaktif}
      >
        {label}
      </button>
    </div>
  );
}

export default function KontrolPipeline() {
  const { refresh } = useRefresh();
  const [status, setStatus] = useState(null);
  const [galatStatus, setGalatStatus] = useState(null);
  const [sesi, setSesi] = useState(() => statusToken());
  const [detak, setDetak] = useState(() => Date.now());
  const [modal, setModal] = useState(false);
  const [pending, setPending] = useState(null);
  const [form, setForm] = useState({ username: "", password: "" });
  const [loginGalat, setLoginGalat] = useState(null);
  const [loginMemuat, setLoginMemuat] = useState(false);
  const [memproses, setMemproses] = useState(null);
  const [pesan, setPesan] = useState({});
  const [diluncurkan, setDiluncurkan] = useState({});
  const [konfirmasi, setKonfirmasi] = useState(null);
  const [mode, setMode] = useState("masuk");
  const [daftarForm, setDaftarForm] = useState({ username: "", password: "", konfirmasi: "" });
  const [daftarGalat, setDaftarGalat] = useState(null);
  const [daftarMemuat, setDaftarMemuat] = useState(false);
  const [daftarSukses, setDaftarSukses] = useState(null);
  const [antrean, setAntrean] = useState(null);
  const [antreanGalat, setAntreanGalat] = useState(null);
  const [antreanMemuat, setAntreanMemuat] = useState(false);
  const [memprosesAkun, setMemprosesAkun] = useState(null);

  const sisaKey = sesi.ada && sesi.exp ? Math.max(0, sesi.exp - Math.floor(detak / 1000)) : 0;
  const sesiAktif = Boolean(sesi.ada && sisaKey > 0);
  const isAdmin = sesiAktif && String(sesi.role || "").toLowerCase() === "admin";

  const muatStatus = useCallback(async () => {
    try {
      const data = await apiGet("/api/pipeline/status");
      setStatus(data);
      setGalatStatus(null);
    } catch (error) {
      setGalatStatus(error);
    }
  }, []);

  useEffect(() => {
    muatStatus();
  }, [muatStatus]);

  useEffect(() => {
    const id = window.setInterval(() => setDetak(Date.now()), 30_000);
    return () => window.clearInterval(id);
  }, []);

  const muatAntrean = useCallback(async () => {
    const token = bacaToken();
    if (!token) {
      setAntrean(null);
      return;
    }
    setAntreanMemuat(true);
    try {
      const data = await apiGet("/api/auth/pending", { token });
      setAntrean(data?.akun || []);
      setAntreanGalat(null);
    } catch (error) {
      setAntreanGalat(error);
    } finally {
      setAntreanMemuat(false);
    }
  }, []);

  useEffect(() => {
    if (isAdmin) {
      muatAntrean();
    } else {
      setAntrean(null);
      setAntreanGalat(null);
    }
  }, [isAdmin, sesi.token, muatAntrean]);

  useEffect(() => {
    const sedangJalan = Boolean(status?.sibuk) || Boolean(memproses) || Object.keys(diluncurkan).length > 0;
    const id = window.setInterval(muatStatus, sedangJalan ? 5_000 : 30_000);
    return () => window.clearInterval(id);
  }, [status?.sibuk, memproses, diluncurkan, muatStatus]);

  useEffect(() => {
    if (!status || Object.keys(diluncurkan).length === 0) return;
    const selesai = [];
    for (const [jenis, nama] of Object.entries(diluncurkan)) {
      const job = (status.jobs || []).find((item) => item.jenis === jenis);
      if (!job || job.berjalan) continue;
      if (job.terakhir?.nama === nama) {
        const sukses = String(job.terakhir.status || "").toLowerCase() === "succeeded";
        selesai.push({ jenis, nama, sukses, durasi: job.terakhir.durasi_detik });
      }
    }
    if (selesai.length === 0) return;

    setDiluncurkan((sebelumnya) => {
      const berikut = { ...sebelumnya };
      selesai.forEach((item) => delete berikut[item.jenis]);
      return berikut;
    });
    setPesan((sebelumnya) => {
      const berikut = { ...sebelumnya };
      selesai.forEach((item) => {
        berikut[item.jenis] = {
          tipe: item.sukses ? "sukses" : "galat",
          teks: item.sukses
            ? `Selesai${item.durasi != null ? ` dalam ${item.durasi} detik` : ""}. Data dimuat ulang.`
            : `Eksekusi ${item.nama} gagal. Periksa log Container Apps Job.`,
        };
      });
      return berikut;
    });
    if (selesai.some((item) => item.sukses)) {
      refresh();
    }
  }, [status, diluncurkan, refresh]);

  const jalankan = useCallback(
    async (jenis) => {
      const token = bacaToken();
      if (!token) {
        setPending(jenis);
        setModal(true);
        setLoginGalat(null);
        setMode("masuk");
        return;
      }
      setMemproses(jenis);
      setPesan((sebelumnya) => ({
        ...sebelumnya,
        [jenis]: { tipe: "info", teks: "Mengirim perintah ke Azure Container Apps Job…" },
      }));
      try {
        const data = await apiKirim(`/api/pipeline/${jenis}/jalankan`, {
          method: "POST",
          token,
        });
        const nama = data?.eksekusi?.nama;
        if (nama) {
          setDiluncurkan((sebelumnya) => ({ ...sebelumnya, [jenis]: nama }));
        }
        setPesan((sebelumnya) => ({
          ...sebelumnya,
          [jenis]: {
            tipe: "info",
            teks: nama
              ? `Eksekusi ${nama} dimulai. Menunggu hasil…`
              : "Eksekusi dimulai. Menunggu hasil…",
          },
        }));
        muatStatus();
      } catch (error) {
        if (error?.status === 401) {
          hapusToken();
          setSesi(statusToken());
          setPending(jenis);
          setModal(true);
          setLoginGalat("Key sudah kedaluwarsa. Masuk lagi untuk melanjutkan.");
          setMode("masuk");
          setPesan((sebelumnya) => ({
            ...sebelumnya,
            [jenis]: { tipe: "galat", teks: "Key sudah kedaluwarsa." },
          }));
        } else {
          setPesan((sebelumnya) => ({
            ...sebelumnya,
            [jenis]: { tipe: "galat", teks: error?.message || "Gagal menjalankan pipeline." },
          }));
          muatStatus();
        }
      } finally {
        setMemproses(null);
      }
    },
    [muatStatus]
  );

  const klik = (jenis) => {
    const terkini = statusToken();
    setSesi(terkini);
    if (!terkini.ada) {
      setPending(jenis);
      setModal(true);
      setLoginGalat(null);
      setMode("masuk");
      return;
    }
    if (jenis === "retrain") {
      setKonfirmasi("retrain");
      return;
    }
    jalankan(jenis);
  };

  const masuk = async (event) => {
    event.preventDefault();
    setLoginMemuat(true);
    setLoginGalat(null);
    try {
      const data = await apiKirim("/api/auth/login", {
        method: "POST",
        body: { username: form.username.trim(), password: form.password },
      });
      simpanToken(data.token);
      setSesi(statusToken());
      setModal(false);
      setMode("masuk");
      setDaftarSukses(null);
      setForm((sebelumnya) => ({ ...sebelumnya, password: "" }));
      const jenis = pending;
      setPending(null);
      if (jenis === "retrain") {
        setKonfirmasi("retrain");
      } else if (jenis) {
        await jalankan(jenis);
      }
    } catch (error) {
      const pesanGalat =
        error?.kode === "menunggu_persetujuan"
          ? `${error.message} Coba lagi setelah admin menyetujui.`
          : error?.message || "Gagal masuk.";
      setLoginGalat(pesanGalat);
    } finally {
      setLoginMemuat(false);
    }
  };

  const daftar = async (event) => {
    event.preventDefault();
    setDaftarGalat(null);
    if (daftarForm.password !== daftarForm.konfirmasi) {
      setDaftarGalat("Konfirmasi password belum sama.");
      return;
    }
    setDaftarMemuat(true);
    try {
      const data = await apiKirim("/api/auth/register", {
        method: "POST",
        body: {
          username: daftarForm.username.trim(),
          password: daftarForm.password,
        },
      });
      setDaftarSukses(data?.pesan || "Pendaftaran diterima. Tunggu persetujuan admin.");
      setForm({ username: daftarForm.username.trim(), password: "" });
      setDaftarForm({ username: "", password: "", konfirmasi: "" });
      setPending(null);
      setMode("masuk");
    } catch (error) {
      setDaftarGalat(error?.message || "Pendaftaran gagal.");
    } finally {
      setDaftarMemuat(false);
    }
  };

  const putuskanAkun = async (username, aksi) => {
    const token = bacaToken();
    if (!token) return;
    setMemprosesAkun(username);
    try {
      await apiKirim(`/api/auth/${aksi}/${encodeURIComponent(username)}`, {
        method: "POST",
        token,
      });
      await muatAntrean();
    } catch (error) {
      setAntreanGalat(error);
    } finally {
      setMemprosesAkun(null);
    }
  };

  const keluar = () => {
    hapusToken();
    setSesi(statusToken());
    setPesan({});
    setDiluncurkan({});
    setAntrean(null);
    setAntreanGalat(null);
  };

  const tutupModal = () => {
    setModal(false);
    setPending(null);
    setLoginGalat(null);
    setMode("masuk");
    setDaftarGalat(null);
    setDaftarSukses(null);
    setForm((sebelumnya) => ({ ...sebelumnya, password: "" }));
    setDaftarForm({ username: "", password: "", konfirmasi: "" });
  };

  const jobs = status?.jobs || [];
  const aktif = status?.aktif;
  const labelPending =
    pending === "retrain" ? "Retrain" : pending === "inferensi" ? "inferensi" : "pipeline";

  return (
    <Kartu>
      <KartuHeader
        judul="Kontrol Pipeline"
        deskripsi="Jalankan inferensi atau retrain kapan saja dari dashboard"
        ikon={IkonAktivitas}
        aksi={
          sesiAktif ? (
            <span className="flex flex-wrap items-center gap-2">
              <Badge tone="sukses">
                {sesi.username} · {sesi.role || "operator"} · key {formatSisaDetik(sisaKey)}
              </Badge>
              <button type="button" className="tombol px-2 py-1 text-[11px]" onClick={keluar}>
                Keluar
              </button>
            </span>
          ) : (
            <button
              type="button"
              className="tombol px-2.5 py-1.5 text-[11px]"
              onClick={() => {
                setPending(null);
                setModal(true);
                setLoginGalat(null);
                setMode("masuk");
              }}
            >
              Masuk
            </button>
          )
        }
      />

      <div className="space-y-3 p-5">
        {!status && !galatStatus ? (
          <div className="grid gap-3 sm:grid-cols-2">
            <Skeleton className="h-32 w-full rounded-xl" />
            <Skeleton className="h-32 w-full rounded-xl" />
          </div>
        ) : null}

        {galatStatus ? (
          <p className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-300">
            Status pipeline tidak bisa dimuat: {galatStatus.message}
          </p>
        ) : null}

        {status && !aktif ? (
          <p className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-200">
            Trigger manual belum aktif di server. Lengkapi konfigurasi operator dan job Azure.
          </p>
        ) : null}

        {status && status.sibuk ? (
          <p className="rounded-lg border border-sky-200 bg-sky-50 px-3 py-2 text-xs text-sky-800 dark:border-sky-500/30 dark:bg-sky-500/10 dark:text-sky-200">
            Pipeline {status.sibuk} sedang berjalan. Tombol lain dikunci sampai selesai.
          </p>
        ) : null}

        {jobs.length > 0 ? (
          <div className="grid gap-3 sm:grid-cols-2">
            {jobs.map((job) => (
              <PanelJob
                key={job.jenis}
                job={job}
                sesiAktif={sesiAktif}
                memproses={memproses}
                sibuk={status.sibuk}
                pesan={pesan[job.jenis]}
                konfirmasi={konfirmasi === job.jenis}
                onClick={() => klik(job.jenis)}
                onKonfirmasi={() => {
                  setKonfirmasi(null);
                  jalankan("retrain");
                }}
                onBatal={() => setKonfirmasi(null)}
              />
            ))}
          </div>
        ) : null}

        {isAdmin ? (
          <div className="rounded-xl border border-slate-200 bg-slate-50/60 p-4 dark:border-slate-800 dark:bg-slate-800/30">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <p className="text-xs font-semibold text-slate-800 dark:text-slate-100">
                  Persetujuan Akun
                </p>
                <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                  {antrean?.length ? `${antrean.length} akun menunggu` : "Tidak ada akun menunggu"}
                </p>
              </div>
              <button
                type="button"
                className="tombol px-2 py-1 text-[11px]"
                onClick={muatAntrean}
                disabled={antreanMemuat}
              >
                {antreanMemuat ? "Memuat…" : "Muat ulang"}
              </button>
            </div>

            {antreanGalat ? (
              <p className="mt-2 text-[11px] text-rose-600 dark:text-rose-400">
                {antreanGalat.message}
              </p>
            ) : null}

            {antrean && antrean.length === 0 ? (
              <p className="mt-2 text-[11px] text-slate-400 dark:text-slate-500">
                Belum ada pendaftaran baru.
              </p>
            ) : null}

            <div className="mt-2 space-y-2">
              {(antrean || []).map((akun) => (
                <div
                  key={akun.username}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-white/80 px-3 py-2 dark:bg-slate-900/50"
                >
                  <div className="min-w-0">
                    <p className="truncate font-mono text-[11px] text-slate-700 dark:text-slate-200">
                      {akun.username}
                    </p>
                    <p className="text-[10px] text-slate-400">
                      {akun.dibuat ? formatTanggalJam(akun.dibuat) : "waktu tidak tercatat"}
                    </p>
                  </div>
                  <div className="flex gap-1.5">
                    <button
                      type="button"
                      className="tombol px-2 py-1 text-[11px]"
                      disabled={memprosesAkun === akun.username}
                      onClick={() => putuskanAkun(akun.username, "approve")}
                    >
                      Setujui
                    </button>
                    <button
                      type="button"
                      className="tombol px-2 py-1 text-[11px]"
                      disabled={memprosesAkun === akun.username}
                      onClick={() => putuskanAkun(akun.username, "reject")}
                    >
                      Tolak
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        ) : null}

        <p className="flex items-start gap-1.5 text-[10px] leading-relaxed text-slate-400 dark:text-slate-500">
          <IkonPelindung className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          Tombol selalu tersedia. Jika key sudah kedaluwarsa, dashboard meminta login dan
          melanjutkan perintah yang tadi diklik. Key berlaku 12 jam; akun baru harus disetujui admin.
        </p>
      </div>

      {modal ? (
        <div
          className="fixed inset-0 z-[70] flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-label="Masuk operator"
        >
          <div className="w-full max-w-sm rounded-2xl border border-slate-200 bg-white p-5 shadow-2xl dark:border-slate-700 dark:bg-slate-900">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                  {mode === "daftar" ? "Daftar akun operator" : "Masuk sebagai operator"}
                </h3>
                <p className="mt-1 text-xs leading-relaxed text-slate-500 dark:text-slate-400">
                  {mode === "daftar"
                    ? "Akun baru harus disetujui admin sebelum bisa login dan mendapat key 12 jam."
                    : pending
                      ? `Key berlaku 12 jam. Setelah masuk, ${labelPending} langsung dijalankan.`
                      : "Key berlaku 12 jam. Setelah masuk, tombol pipeline bisa dipakai."}
                </p>
              </div>
              <button
                type="button"
                onClick={tutupModal}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
                aria-label="Tutup"
              >
                <IkonTutup className="h-4 w-4" />
              </button>
            </div>

            <div className="mt-3 inline-flex w-full rounded-lg bg-slate-100 p-1 dark:bg-slate-800">
              {[
                { id: "masuk", label: "Masuk" },
                { id: "daftar", label: "Daftar" },
              ].map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    setMode(item.id);
                    setLoginGalat(null);
                    setDaftarGalat(null);
                  }}
                  aria-pressed={mode === item.id}
                  className={`flex-1 rounded-md px-2.5 py-1 text-[11px] font-semibold transition ${
                    mode === item.id
                      ? "bg-white text-slate-900 shadow-sm dark:bg-slate-700 dark:text-white"
                      : "text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200"
                  }`}
                >
                  {item.label}
                </button>
              ))}
            </div>

            {daftarSukses && mode === "masuk" ? (
              <p className="mt-3 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-[11px] leading-relaxed text-emerald-700 dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-300">
                {daftarSukses}
              </p>
            ) : null}

            {mode === "masuk" ? (
              <form className="mt-3 space-y-3" onSubmit={masuk}>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300">
                  Username
                  <input
                    className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-800 outline-none focus:border-brand-400 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                    value={form.username}
                    onChange={(event) =>
                      setForm((sebelumnya) => ({ ...sebelumnya, username: event.target.value }))
                    }
                    autoComplete="username"
                    autoFocus
                    required
                  />
                </label>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300">
                  Password
                  <input
                    type="password"
                    className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-800 outline-none focus:border-brand-400 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                    value={form.password}
                    onChange={(event) =>
                      setForm((sebelumnya) => ({ ...sebelumnya, password: event.target.value }))
                    }
                    autoComplete="current-password"
                    required
                  />
                </label>
                {loginGalat ? (
                  <p className="text-xs leading-relaxed text-rose-600 dark:text-rose-400">{loginGalat}</p>
                ) : null}
                <button type="submit" className="tombol w-full justify-center" disabled={loginMemuat}>
                  {loginMemuat ? "Memeriksa…" : "Masuk"}
                </button>
                <button
                  type="button"
                  className="w-full text-center text-[11px] font-medium text-brand-600 hover:underline dark:text-brand-300"
                  onClick={() => {
                    setMode("daftar");
                    setLoginGalat(null);
                    setDaftarGalat(null);
                    setDaftarForm((sebelumnya) => ({
                      ...sebelumnya,
                      username: sebelumnya.username || form.username,
                    }));
                  }}
                >
                  Belum punya akun? Daftar
                </button>
              </form>
            ) : (
              <form className="mt-3 space-y-3" onSubmit={daftar}>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300">
                  Username
                  <input
                    className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-800 outline-none focus:border-brand-400 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                    value={daftarForm.username}
                    onChange={(event) =>
                      setDaftarForm((sebelumnya) => ({ ...sebelumnya, username: event.target.value }))
                    }
                    autoComplete="username"
                    placeholder="3–32 huruf kecil, angka, titik, _ atau -"
                    autoFocus
                    required
                  />
                </label>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300">
                  Password
                  <input
                    type="password"
                    className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-800 outline-none focus:border-brand-400 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                    value={daftarForm.password}
                    onChange={(event) =>
                      setDaftarForm((sebelumnya) => ({ ...sebelumnya, password: event.target.value }))
                    }
                    autoComplete="new-password"
                    minLength={8}
                    required
                  />
                </label>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300">
                  Konfirmasi password
                  <input
                    type="password"
                    className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-800 outline-none focus:border-brand-400 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                    value={daftarForm.konfirmasi}
                    onChange={(event) =>
                      setDaftarForm((sebelumnya) => ({
                        ...sebelumnya,
                        konfirmasi: event.target.value,
                      }))
                    }
                    autoComplete="new-password"
                    minLength={8}
                    required
                  />
                </label>
                {daftarGalat ? (
                  <p className="text-xs leading-relaxed text-rose-600 dark:text-rose-400">{daftarGalat}</p>
                ) : null}
                <button type="submit" className="tombol w-full justify-center" disabled={daftarMemuat}>
                  {daftarMemuat ? "Mengirim…" : "Kirim pendaftaran"}
                </button>
              </form>
            )}

            <p className="mt-3 text-[10px] leading-relaxed text-slate-400 dark:text-slate-500">
              Key disimpan di sesi browser dan hanya dikirim ke server dashboard ini. Akun hasil
              pendaftaran berstatus pending sampai disetujui admin.
            </p>
          </div>
        </div>
      ) : null}
    </Kartu>
  );
}
