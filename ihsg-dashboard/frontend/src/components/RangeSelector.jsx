const PILIHAN = [
  { id: "1M", label: "1M" },
  { id: "3M", label: "3M" },
  { id: "6M", label: "6M" },
  { id: "1Y", label: "1Y" },
  { id: "all", label: "Semua" },
];

export default function RangeSelector({ nilai, onChange, disabled = false }) {
  return (
    <div
      className="inline-flex rounded-lg bg-slate-100 p-1 dark:bg-slate-800"
      role="group"
      aria-label="Rentang waktu grafik"
    >
      {PILIHAN.map((item) => {
        const aktif = nilai === item.id;
        return (
          <button
            key={item.id}
            type="button"
            onClick={() => onChange(item.id)}
            disabled={disabled}
            aria-pressed={aktif}
            className={`rounded-md px-2.5 py-1 text-[11px] font-semibold transition disabled:cursor-not-allowed ${
              aktif
                ? "bg-white text-slate-900 shadow-sm dark:bg-slate-700 dark:text-white"
                : "text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200"
            }`}
          >
            {item.label}
          </button>
        );
      })}
    </div>
  );
}
