// Kumpulan ikon SVG kecil (stroke = currentColor) agar tidak perlu paket ikon.

const dasar = {
  viewBox: "0 0 24 24",
  fill: "none",
  stroke: "currentColor",
  strokeWidth: 1.8,
  strokeLinecap: "round",
  strokeLinejoin: "round",
  "aria-hidden": true,
};

export function IkonGrafik({ className = "h-5 w-5" }) {
  return (
    <svg {...dasar} className={className}>
      <path d="M3 3v18h18" />
      <path d="m7 15 3-4 3 3 5-7" />
    </svg>
  );
}

export function IkonLapisan({ className = "h-5 w-5" }) {
  return (
    <svg {...dasar} className={className}>
      <path d="m12 3 9 5-9 5-9-5 9-5Z" />
      <path d="m3 13 9 5 9-5" />
      <path d="m3 17 9 5 9-5" />
    </svg>
  );
}

export function IkonMatahari({ className = "h-5 w-5" }) {
  return (
    <svg {...dasar} className={className}>
      <circle cx="12" cy="12" r="4" />
      <path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" />
    </svg>
  );
}

export function IkonBulan({ className = "h-5 w-5" }) {
  return (
    <svg {...dasar} className={className}>
      <path d="M21 12.8A8.5 8.5 0 1 1 11.2 3a6.5 6.5 0 0 0 9.8 9.8Z" />
    </svg>
  );
}

export function IkonMenu({ className = "h-5 w-5" }) {
  return (
    <svg {...dasar} className={className}>
      <path d="M4 6h16M4 12h16M4 18h16" />
    </svg>
  );
}

export function IkonTutup({ className = "h-5 w-5" }) {
  return (
    <svg {...dasar} className={className}>
      <path d="m6 6 12 12M18 6 6 18" />
    </svg>
  );
}

export function IkonSegarkan({ className = "h-5 w-5" }) {
  return (
    <svg {...dasar} className={className}>
      <path d="M21 12a9 9 0 1 1-2.6-6.4" />
      <path d="M21 3v6h-6" />
    </svg>
  );
}

export function IkonUnduh({ className = "h-5 w-5" }) {
  return (
    <svg {...dasar} className={className}>
      <path d="M12 3v12" />
      <path d="m7 10 5 5 5-5" />
      <path d="M5 21h14" />
    </svg>
  );
}

export function IkonKiri({ className = "h-4 w-4" }) {
  return (
    <svg {...dasar} className={className}>
      <path d="m15 18-6-6 6-6" />
    </svg>
  );
}

export function IkonKanan({ className = "h-4 w-4" }) {
  return (
    <svg {...dasar} className={className}>
      <path d="m9 18 6-6-6-6" />
    </svg>
  );
}

export function IkonNaik({ className = "h-4 w-4" }) {
  return (
    <svg {...dasar} className={className}>
      <path d="M7 17 17 7" />
      <path d="M9 7h8v8" />
    </svg>
  );
}

export function IkonTurun({ className = "h-4 w-4" }) {
  return (
    <svg {...dasar} className={className}>
      <path d="M7 7l10 10" />
      <path d="M17 9v8H9" />
    </svg>
  );
}

export function IkonPeringatan({ className = "h-5 w-5" }) {
  return (
    <svg {...dasar} className={className}>
      <path d="M10.3 3.7 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.7a2 2 0 0 0-3.4 0Z" />
      <path d="M12 9v4M12 17h.01" />
    </svg>
  );
}

export function IkonInfo({ className = "h-5 w-5" }) {
  return (
    <svg {...dasar} className={className}>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 11v5M12 8h.01" />
    </svg>
  );
}

export function IkonCentang({ className = "h-5 w-5" }) {
  return (
    <svg {...dasar} className={className}>
      <path d="m4 12.5 5 5L20 6.5" />
    </svg>
  );
}

export function IkonJam({ className = "h-5 w-5" }) {
  return (
    <svg {...dasar} className={className}>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 7v5l3 2" />
    </svg>
  );
}

export function IkonBasisData({ className = "h-5 w-5" }) {
  return (
    <svg {...dasar} className={className}>
      <ellipse cx="12" cy="5" rx="8" ry="3" />
      <path d="M4 5v6c0 1.7 3.6 3 8 3s8-1.3 8-3V5" />
      <path d="M4 11v6c0 1.7 3.6 3 8 3s8-1.3 8-3v-6" />
    </svg>
  );
}

export function IkonAwan({ className = "h-5 w-5" }) {
  return (
    <svg {...dasar} className={className}>
      <path d="M17.5 19a4.5 4.5 0 0 0 .4-9A7 7 0 0 0 4.6 12 3.5 3.5 0 0 0 6 19h11.5Z" />
    </svg>
  );
}

export function IkonCpu({ className = "h-5 w-5" }) {
  return (
    <svg {...dasar} className={className}>
      <rect x="6" y="6" width="12" height="12" rx="2" />
      <rect x="9.5" y="9.5" width="5" height="5" rx="1" />
      <path d="M9 2v2M15 2v2M9 20v2M15 20v2M2 9h2M2 15h2M20 9h2M20 15h2" />
    </svg>
  );
}

export function IkonAktivitas({ className = "h-5 w-5" }) {
  return (
    <svg {...dasar} className={className}>
      <path d="M3 12h4l2.5-7 5 14L17 12h4" />
    </svg>
  );
}

export function IkonPelindung({ className = "h-5 w-5" }) {
  return (
    <svg {...dasar} className={className}>
      <path d="M12 3 5 6v6c0 4.4 3 7.6 7 9 4-1.4 7-4.6 7-9V6l-7-3Z" />
      <path d="m9 12 2 2 4-4" />
    </svg>
  );
}

export function IkonKotak({ className = "h-5 w-5" }) {
  return (
    <svg {...dasar} className={className}>
      <path d="m21 8-9-5-9 5v8l9 5 9-5V8Z" />
      <path d="m3.3 8.3 8.7 4.8 8.7-4.8M12 21v-8" />
    </svg>
  );
}

export function IkonDokumen({ className = "h-5 w-5" }) {
  return (
    <svg {...dasar} className={className}>
      <path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8l-5-5Z" />
      <path d="M14 3v5h5M9 13h6M9 17h6" />
    </svg>
  );
}

export function IkonEksternal({ className = "h-4 w-4" }) {
  return (
    <svg {...dasar} className={className}>
      <path d="M14 4h6v6" />
      <path d="M20 4 10 14" />
      <path d="M19 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1h5" />
    </svg>
  );
}

export function IkonPanah({ className = "h-4 w-4" }) {
  return (
    <svg {...dasar} className={className}>
      <path d="M5 12h14M13 6l6 6-6 6" />
    </svg>
  );
}
