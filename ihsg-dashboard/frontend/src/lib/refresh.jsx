import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { apiGet, apiPost } from "../api/client";

const RefreshContext = createContext({
  version: 0,
  health: null,
  healthError: null,
  healthLoading: true,
  refreshing: false,
  pesan: null,
  refresh: () => Promise.resolve(false),
  tutupPesan: () => {},
});

/**
 * Menyimpan status kesehatan backend dan menyediakan tombol refresh global.
 * Setiap refresh menaikkan `version`, sehingga semua hook `useApi` memuat ulang.
 */
export function RefreshProvider({ children }) {
  const [version, setVersion] = useState(0);
  const [health, setHealth] = useState(null);
  const [healthError, setHealthError] = useState(null);
  const [healthLoading, setHealthLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [pesan, setPesan] = useState(null);
  const timerRef = useRef(null);

  const muatHealth = useCallback(async () => {
    try {
      const data = await apiGet("/api/health");
      setHealth(data);
      setHealthError(null);
    } catch (err) {
      setHealthError(err);
    } finally {
      setHealthLoading(false);
    }
  }, []);

  useEffect(() => {
    muatHealth();
    const id = window.setInterval(muatHealth, 60_000);
    return () => window.clearInterval(id);
  }, [muatHealth, version]);

  useEffect(() => {
    if (!pesan) return undefined;
    if (timerRef.current) window.clearTimeout(timerRef.current);
    timerRef.current = window.setTimeout(() => setPesan(null), 6000);
    return () => {
      if (timerRef.current) window.clearTimeout(timerRef.current);
    };
  }, [pesan]);

  const refresh = useCallback(async () => {
    setRefreshing(true);
    try {
      const data = await apiPost("/api/refresh");
      setPesan({ tipe: "sukses", teks: `Data dimuat ulang (${data.jumlah_baris} baris).` });
      setVersion((nilai) => nilai + 1);
      await muatHealth();
      return true;
    } catch (err) {
      setPesan({ tipe: "galat", teks: err?.message || "Gagal memuat ulang data." });
      return false;
    } finally {
      setRefreshing(false);
    }
  }, [muatHealth]);

  const tutupPesan = useCallback(() => setPesan(null), []);

  const nilai = useMemo(
    () => ({
      version,
      health,
      healthError,
      healthLoading,
      refreshing,
      pesan,
      refresh,
      tutupPesan,
    }),
    [version, health, healthError, healthLoading, refreshing, pesan, refresh, tutupPesan]
  );

  return <RefreshContext.Provider value={nilai}>{children}</RefreshContext.Provider>;
}

export const useRefresh = () => useContext(RefreshContext);
