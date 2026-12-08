// Penyimpanan token operator di browser. Validasi sebenarnya tetap di server.
const KUNCI = "ihsg-token";

export function simpanToken(token) {
  try {
    sessionStorage.setItem(KUNCI, token);
  } catch {
    // sessionStorage bisa diblokir; token tetap dipakai sampai halaman ditutup.
  }
}

export function bacaToken() {
  try {
    return sessionStorage.getItem(KUNCI);
  } catch {
    return null;
  }
}

export function hapusToken() {
  try {
    sessionStorage.removeItem(KUNCI);
  } catch {
    // abaikan
  }
}

function decodeBagian(teks) {
  const dasar = teks.replace(/-/g, "+").replace(/_/g, "/");
  const padding = "=".repeat((4 - (dasar.length % 4)) % 4);
  try {
    const biner = atob(dasar + padding);
    const bytes = Uint8Array.from(biner, (huruf) => huruf.charCodeAt(0));
    return JSON.parse(new TextDecoder().decode(bytes));
  } catch {
    return null;
  }
}

export function decodeToken(token) {
  if (!token || typeof token !== "string") return null;
  const bagian = token.split(".");
  if (bagian.length !== 3) return null;
  return decodeBagian(bagian[1]);
}

/** Status key yang tersimpan: ada/tidak, username, sisa detik. */
export function statusToken() {
  const token = bacaToken();
  if (!token) return { ada: false, token: null };
  const payload = decodeToken(token);
  if (!payload || !payload.exp) return { ada: false, token: null, rusak: true };
  const sisa = payload.exp * 1000 - Date.now();
  if (sisa <= 0) {
    return {
      ada: false,
      token: null,
      kedaluwarsa: true,
      username: payload.sub,
    };
  }
  return {
    ada: true,
    token,
    username: payload.sub,
    role: payload.role,
    exp: payload.exp,
    sisaDetik: Math.floor(sisa / 1000),
  };
}

export function formatSisaDetik(detik) {
  if (detik == null || detik <= 0) return "kedaluwarsa";
  const hari = Math.floor(detik / 86400);
  const jam = Math.floor((detik % 86400) / 3600);
  const menit = Math.floor((detik % 3600) / 60);
  if (hari > 0) return `${hari}h ${jam}j`;
  if (jam > 0) return `${jam}j ${menit}m`;
  return `${menit}m`;
}
