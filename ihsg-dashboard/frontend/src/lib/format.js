// Utilitas format angka/tanggal dengan locale Indonesia.
// Semua fungsi mengembalikan em dash (—) untuk nilai yang tidak tersedia.

const BULAN_SINGKAT = [
  "Jan", "Feb", "Mar", "Apr", "Mei", "Jun",
  "Jul", "Agu", "Sep", "Okt", "Nov", "Des",
];

const BULAN_PANJANG = [
  "Januari", "Februari", "Maret", "April", "Mei", "Juni",
  "Juli", "Agustus", "September", "Oktober", "November", "Desember",
];

export function keAngka(nilai) {
  if (nilai === null || nilai === undefined || nilai === "") return null;
  const angka = typeof nilai === "number" ? nilai : Number(nilai);
  return Number.isFinite(angka) ? angka : null;
}

export function formatAngka(nilai, desimal = 2) {
  const angka = keAngka(nilai);
  if (angka === null) return "—";
  return new Intl.NumberFormat("id-ID", {
    minimumFractionDigits: desimal,
    maximumFractionDigits: desimal,
  }).format(angka);
}

export const formatPoin = (nilai, desimal = 2) => formatAngka(nilai, desimal);

export function formatPersen(nilai, desimal = 2) {
  const angka = keAngka(nilai);
  if (angka === null) return "—";
  const tanda = angka > 0 ? "+" : "";
  return `${tanda}${formatAngka(angka, desimal)}%`;
}

export function formatVolume(nilai) {
  const angka = keAngka(nilai);
  if (angka === null) return "—";
  const abs = Math.abs(angka);
  if (abs >= 1e12) return `${formatAngka(angka / 1e12, 2)} triliun`;
  if (abs >= 1e9) return `${formatAngka(angka / 1e9, 2)} miliar`;
  if (abs >= 1e6) return `${formatAngka(angka / 1e6, 2)} juta`;
  if (abs >= 1e3) return `${formatAngka(angka / 1e3, 2)} ribu`;
  return formatAngka(angka, 0);
}

export function formatVolumeSingkat(nilai) {
  const angka = keAngka(nilai);
  if (angka === null) return "—";
  const abs = Math.abs(angka);
  if (abs >= 1e12) return `${formatAngka(angka / 1e12, 1)} T`;
  if (abs >= 1e9) return `${formatAngka(angka / 1e9, 1)} M`;
  if (abs >= 1e6) return `${formatAngka(angka / 1e6, 1)} jt`;
  if (abs >= 1e3) return `${formatAngka(angka / 1e3, 0)} rb`;
  return formatAngka(angka, 0);
}

export function formatUkuran(bytes) {
  const angka = keAngka(bytes);
  if (angka === null) return "—";
  if (angka >= 1024 ** 4) return `${formatAngka(angka / 1024 ** 4, 2)} TB`;
  if (angka >= 1024 ** 3) return `${formatAngka(angka / 1024 ** 3, 2)} GB`;
  if (angka >= 1024 ** 2) return `${formatAngka(angka / 1024 ** 2, 1)} MB`;
  if (angka >= 1024) return `${formatAngka(angka / 1024, 1)} KB`;
  return `${formatAngka(angka, 0)} B`;
}

function bagianTanggal(iso) {
  if (!iso) return null;
  const cocok = String(iso).slice(0, 10).match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!cocok) return null;
  const bulan = Number(cocok[2]);
  if (bulan < 1 || bulan > 12) return null;
  return { tahun: Number(cocok[1]), bulan, hari: Number(cocok[3]) };
}

export function formatTanggal(iso) {
  const bagian = bagianTanggal(iso);
  if (!bagian) return "—";
  return `${String(bagian.hari).padStart(2, "0")} ${BULAN_SINGKAT[bagian.bulan - 1]} ${bagian.tahun}`;
}

export function formatTanggalPanjang(iso) {
  const bagian = bagianTanggal(iso);
  if (!bagian) return "—";
  return `${bagian.hari} ${BULAN_PANJANG[bagian.bulan - 1]} ${bagian.tahun}`;
}

export function tanggalPendek(iso) {
  const bagian = bagianTanggal(iso);
  if (!bagian) return "";
  return `${String(bagian.hari).padStart(2, "0")}/${String(bagian.bulan).padStart(2, "0")}`;
}

export function formatTanggalJam(iso) {
  if (!iso) return "—";
  const tanggal = new Date(iso);
  if (Number.isNaN(tanggal.getTime())) return "—";
  const teks = new Intl.DateTimeFormat("id-ID", {
    timeZone: "Asia/Jakarta",
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(tanggal);
  return `${teks} WIB`;
}

export function arahAngka(nilai) {
  const angka = keAngka(nilai);
  if (angka === null) return "datar";
  if (angka > 0) return "naik";
  if (angka < 0) return "turun";
  return "datar";
}
