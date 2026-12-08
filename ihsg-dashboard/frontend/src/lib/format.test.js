import { describe, expect, it } from "vitest";
import {
  formatAngka,
  formatPersen,
  formatPoin,
  formatTanggal,
  formatTanggalJam,
  formatTanggalPanjang,
  formatUkuran,
  formatVolume,
  formatVolumeSingkat,
  tanggalPendek,
} from "./format";

describe("format angka", () => {
  it("memakai pemisah desimal dan ribuan Indonesia", () => {
    expect(formatAngka(7123.456)).toBe("7.123,46");
    expect(formatAngka(7000, 0)).toBe("7.000");
  });

  it("mengembalikan em dash untuk nilai kosong", () => {
    expect(formatAngka(null)).toBe("—");
    expect(formatAngka(Number.NaN)).toBe("—");
    expect(formatPoin(undefined)).toBe("—");
  });

  it("memberi tanda plus hanya untuk nilai positif", () => {
    expect(formatPersen(1.236)).toBe("+1,24%");
    expect(formatPersen(-0.5)).toBe("-0,50%");
    expect(formatPersen(0)).toBe("0,00%");
  });
});

describe("format volume dan ukuran", () => {
  it("memilih satuan volume yang sesuai", () => {
    expect(formatVolume(14_200_000_000)).toBe("14,20 miliar");
    expect(formatVolume(2_500_000)).toBe("2,50 juta");
    expect(formatVolumeSingkat(14_200_000_000)).toBe("14,2 M");
    expect(formatVolumeSingkat(500)).toBe("500");
  });

  it("memformat ukuran byte", () => {
    expect(formatUkuran(1536)).toBe("1,5 KB");
    expect(formatUkuran(5 * 1024 * 1024)).toBe("5,0 MB");
  });
});

describe("format tanggal", () => {
  it("membaca tanggal ISO tanpa pergeseran zona waktu", () => {
    expect(formatTanggal("2026-11-28T00:00:00")).toBe("28 Nov 2026");
    expect(formatTanggalPanjang("2026-01-02")).toBe("2 Januari 2026");
    expect(tanggalPendek("2026-11-28")).toBe("28/11");
  });

  it("menangani nilai tidak valid", () => {
    expect(formatTanggal(null)).toBe("—");
    expect(formatTanggal("bukan-tanggal")).toBe("—");
    expect(formatTanggalJam("bukan-tanggal")).toBe("—");
  });

  it("menampilkan waktu WIB", () => {
    expect(formatTanggalJam("2026-11-30T08:00:00Z")).toContain("WIB");
  });
});
