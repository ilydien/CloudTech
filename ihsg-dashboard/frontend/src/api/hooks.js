import { useCallback, useEffect, useState } from "react";
import { useRefresh } from "../lib/refresh";
import { apiGet } from "./client";

/**
 * Hook GET sederhana dengan AbortController, loading, error, dan reload manual.
 * Data otomatis dimuat ulang saat refresh global menaikkan `version`.
 */
export function useApi(path, { aktif = true } = {}) {
  const { version } = useRefresh();
  const [state, setState] = useState({ data: null, loading: Boolean(aktif && path), error: null });
  const [nonce, setNonce] = useState(0);

  useEffect(() => {
    if (!aktif || !path) {
      setState({ data: null, loading: false, error: null });
      return undefined;
    }

    const kontrol = new AbortController();
    setState((sebelumnya) => ({ ...sebelumnya, loading: true, error: null }));

    apiGet(path, { signal: kontrol.signal })
      .then((data) => setState({ data, loading: false, error: null }))
      .catch((error) => {
        if (error?.name === "AbortError") return;
        setState({ data: null, loading: false, error });
      });

    return () => kontrol.abort();
  }, [path, version, nonce, aktif]);

  const reload = useCallback(() => setNonce((nilai) => nilai + 1), []);

  return { ...state, reload };
}
