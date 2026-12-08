const BASE = (import.meta.env.VITE_API_BASE || "").replace(/\/$/, "");

export class ApiError extends Error {
  constructor(pesan, status, detail, kode) {
    super(pesan);
    this.name = "ApiError";
    this.status = status;
    this.detail = detail;
    this.kode = kode;
  }
}

async function minta(path, options = {}) {
  let respons;
  try {
    respons = await fetch(`${BASE}${path}`, {
      ...options,
      headers: { Accept: "application/json", ...(options.headers || {}) },
    });
  } catch (err) {
    if (err?.name === "AbortError") throw err;
    throw new ApiError(
      "Tidak dapat menghubungi server. Periksa koneksi atau pastikan backend berjalan.",
      0,
      String(err)
    );
  }

  const teks = await respons.text();
  let data = null;
  if (teks) {
    try {
      data = JSON.parse(teks);
    } catch {
      data = null;
    }
  }

  if (!respons.ok) {
    const galat = data?.error;
    throw new ApiError(
      galat?.pesan || `Permintaan gagal (HTTP ${respons.status}).`,
      respons.status,
      galat?.detail,
      galat?.kode
    );
  }
  return data;
}

export const apiGet = (path, { signal, token } = {}) =>
  minta(path, {
    signal,
    headers: token ? { Authorization: `Bearer ${token}` } : {},
  });

export const apiPost = (path) => minta(path, { method: "POST" });

export const apiKirim = (path, { method = "POST", body, token, signal } = {}) => {
  const headers = {};
  if (body !== undefined) headers["Content-Type"] = "application/json";
  if (token) headers.Authorization = `Bearer ${token}`;
  return minta(path, {
    method,
    signal,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  });
};
