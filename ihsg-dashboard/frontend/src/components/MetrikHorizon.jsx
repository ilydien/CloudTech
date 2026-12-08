import { useState } from "react";
import { CartesianGrid, Legend, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { formatAngka } from "../lib/format";
import { usePalet } from "../lib/theme";
import { IkonGrafik } from "./icons";
import { EmptyState, ErrorState, Kartu, KartuHeader, Skeleton } from "./ui";

const WARNA_MODEL = ["#2563eb", "#f59e0b", "#10b981", "#8b5cf6", "#ef4444", "#0ea5e9"];

function Segmen({ nilai, onChange, pilihan }) {
  return (
    <div className="inline-flex rounded-lg bg-slate-100 p-1 dark:bg-slate-800">
      {pilihan.map((item) => (
        <button
          key={item.id}
          type="button"
          onClick={() => onChange(item.id)}
          aria-pressed={nilai === item.id}
          className={`rounded-md px-2.5 py-1 text-[11px] font-semibold transition ${
            nilai === item.id
              ? "bg-white text-slate-900 shadow-sm dark:bg-slate-700 dark:text-white"
              : "text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200"
          }`}
        >
          {item.label}
        </button>
      ))}
    </div>
  );
}

export default function MetrikHorizon({ metrics, loading, error, onRetry }) {
  const palet = usePalet();
  const [split, setSplit] = useState("test");
  const [metrik, setMetrik] = useState("qlike");

  const baris = (metrics || []).filter(
    (item) =>
      item.metric === metrik &&
      item.split === split &&
      item.horizon != null &&
      item.value != null
  );
  const model = [...new Set(baris.map((item) => item.model))];
  const horizon = [...new Set(baris.map((item) => Number(item.horizon)))].sort((a, b) => a - b);
  const data = horizon.map((h) => {
    const titik = { horizon: `H${h}` };
    baris
      .filter((item) => Number(item.horizon) === h)
      .forEach((item) => {
        titik[item.model] = item.value;
      });
    return titik;
  });

  return (
    <Kartu className="flex h-full flex-col">
      <KartuHeader
        judul="Metrik per Horizon"
        deskripsi={metrik === "qlike" ? "QLIKE (lebih kecil lebih baik)" : "RMSE volatilitas"}
        ikon={IkonGrafik}
        aksi={
          <Segmen
            nilai={metrik}
            onChange={setMetrik}
            pilihan={[
              { id: "qlike", label: "QLIKE" },
              { id: "rmse_vol", label: "RMSE vol" },
            ]}
          />
        }
      />

      <div className="flex items-center justify-between px-5 pt-3">
        <Segmen
          nilai={split}
          onChange={setSplit}
          pilihan={[
            { id: "test", label: "Test" },
            { id: "val", label: "Validasi" },
          ]}
        />
        <span className="text-[10px] text-slate-400">{model.length} model</span>
      </div>

      {loading && data.length === 0 ? (
        <div className="p-5">
          <Skeleton className="h-[220px] w-full rounded-xl" />
        </div>
      ) : error ? (
        <ErrorState error={error} onRetry={onRetry} judul="Metrik horizon gagal dimuat" />
      ) : data.length === 0 ? (
        <EmptyState
          judul="Metrik horizon belum tersedia"
          deskripsi="Tabel metrics belum berisi nilai QLIKE/RMSE per horizon."
        />
      ) : (
        <div className="h-[250px] w-full px-2 pb-3 pt-2">
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={data} margin={{ top: 8, right: 14, left: 0, bottom: 0 }}>
              <CartesianGrid stroke={palet.grid} strokeDasharray="3 3" vertical={false} />
              <XAxis
                dataKey="horizon"
                tick={{ fill: palet.teks, fontSize: 11 }}
                tickLine={false}
                axisLine={{ stroke: palet.grid }}
              />
              <YAxis
                tick={{ fill: palet.teks, fontSize: 10 }}
                tickLine={false}
                axisLine={false}
                width={40}
                tickFormatter={(nilai) => formatAngka(nilai, 2)}
              />
              <Tooltip
                contentStyle={{
                  backgroundColor: palet.permukaan,
                  border: `1px solid ${palet.grid}`,
                  borderRadius: 12,
                  fontSize: 11,
                }}
                formatter={(nilai, nama) => [formatAngka(nilai, 4), String(nama).toUpperCase()]}
                labelFormatter={(label) => `Horizon ${String(label).replace("H", "")}`}
              />
              <Legend
                formatter={(nilai) => String(nilai).toUpperCase()}
                wrapperStyle={{ fontSize: 10, color: palet.teks }}
              />
              {model.map((nama, indeks) => (
                <Line
                  key={nama}
                  type="monotone"
                  dataKey={nama}
                  stroke={WARNA_MODEL[indeks % WARNA_MODEL.length]}
                  strokeWidth={1.8}
                  dot={false}
                  isAnimationActive={false}
                />
              ))}
            </LineChart>
          </ResponsiveContainer>
        </div>
      )}
    </Kartu>
  );
}
