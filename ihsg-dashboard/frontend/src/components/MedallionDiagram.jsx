// Diagram arsitektur medallion digambar sebagai SVG (bukan gambar statis).

const TAHAP = [
  { judul: "Bronze", sub: "Mentah", warna: "#d97706", ket: "Data pasar mentah dari sumber, disimpan apa adanya.", bawah: ["container", "bronze"] },
  { judul: "Silver", sub: "Bersih", warna: "#64748b", ket: "Pembersihan, validasi tipe, deduplikasi tanggal.", bawah: ["container", "silver"] },
  { judul: "Gold", sub: "Fitur", warna: "#ca8a04", ket: "Tabel Parquet siap analisis: tanggal, harga penutupan, fitur, dan proyeksi.", bawah: ["container", "gold"] },
  { judul: "Model", sub: "Prediksi", warna: "#7c3aed", ket: "Pelatihan dan proyeksi; metrik disimpan di mlartifacts.", bawah: ["container", "mlartifacts"] },
  { judul: "Dashboard", sub: "Visual", warna: "#059669", ket: "FastAPI menyajikan API dan React menampilkan grafik.", bawah: ["Container Apps", "port 8000"] },
];

export default function MedallionDiagram() {
  const lebar = 960;
  const tinggi = 150;

  return (
    <div>
      <div className="overflow-x-auto pb-1">
        <div className="min-w-[760px]">
          <svg
            viewBox={`0 0 ${lebar} ${tinggi}`}
            className="h-[150px] w-full"
            role="img"
            aria-label="Alur arsitektur medallion: Bronze ke Silver ke Gold ke Model ke Dashboard"
          >
            <defs>
              <marker
                id="panahAlur"
                markerWidth="7"
                markerHeight="7"
                refX="6"
                refY="3.5"
                orient="auto"
              >
                <path d="M0 0 L7 3.5 L0 7 z" className="fill-slate-400 dark:fill-slate-500" />
              </marker>
            </defs>

            {TAHAP.map((tahap, indeks) => {
              const x = 14 + indeks * 192;
              return (
                <g key={tahap.judul}>
                  <rect
                    x={x}
                    y={12}
                    width={164}
                    height={118}
                    rx={16}
                    className="fill-white stroke-slate-200 dark:fill-slate-800/60 dark:stroke-slate-700"
                    strokeWidth={1}
                  />
                  <rect x={x + 16} y={12} width={132} height={4} rx={2} fill={tahap.warna} fillOpacity={0.85} />

                  <circle cx={x + 34} cy={54} r={15} fill={tahap.warna} fillOpacity={0.13} />
                  <text
                    x={x + 34}
                    y={59}
                    textAnchor="middle"
                    fontSize="12"
                    fontWeight="700"
                    fill={tahap.warna}
                  >
                    {tahap.judul.slice(0, 1)}
                  </text>

                  <text
                    x={x + 58}
                    y={51}
                    fontSize="13"
                    fontWeight="700"
                    className="fill-slate-900 dark:fill-slate-100"
                  >
                    {tahap.judul}
                  </text>
                  <text
                    x={x + 58}
                    y={67}
                    fontSize="10"
                    className="fill-slate-500 dark:fill-slate-400"
                  >
                    {tahap.sub}
                  </text>

                  <text
                    x={x + 18}
                    y={100}
                    fontSize="9.5"
                    className="fill-slate-400 dark:fill-slate-500"
                  >
                    {tahap.bawah[0]}
                  </text>
                  <text
                    x={x + 18}
                    y={115}
                    fontSize="9.5"
                    className="fill-slate-400 dark:fill-slate-500"
                  >
                    {tahap.bawah[1]}
                  </text>

                  {indeks < TAHAP.length - 1 ? (
                    <line
                      x1={x + 168}
                      y1={71}
                      x2={x + 187}
                      y2={71}
                      className="stroke-slate-400 dark:stroke-slate-500"
                      strokeWidth={1.5}
                      markerEnd="url(#panahAlur)"
                    />
                  ) : null}
                </g>
              );
            })}
          </svg>
        </div>
      </div>

      <div className="mt-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        {TAHAP.map((tahap) => (
          <div
            key={tahap.judul}
            className="rounded-xl border border-slate-100 bg-slate-50/60 px-3.5 py-3 dark:border-slate-800 dark:bg-slate-800/30"
          >
            <p className="flex items-center gap-2 text-xs font-semibold text-slate-800 dark:text-slate-100">
              <span className="h-2 w-2 rounded-full" style={{ background: tahap.warna }} />
              {tahap.judul}
            </p>
            <p className="mt-1 text-[11px] leading-relaxed text-slate-500 dark:text-slate-400">
              {tahap.ket}
            </p>
          </div>
        ))}
      </div>
    </div>
  );
}
