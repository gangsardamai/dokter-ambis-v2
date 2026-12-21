"use client";

import { useState } from "react";
import { setUnlimitedAction } from "./actions";

export function DeviceSwitch({ student, enabled }: { student: string; enabled: boolean }) {
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);

  async function toggle() {
    if (busy || !window.confirm(enabled
      ? "Kembali ke batas 2 perangkat? Hanya dua perangkat terakhir aktif yang dipertahankan."
      : "Izinkan mahasiswa ini menggunakan perangkat tanpa batas?")) return;
    setBusy(true);
    setFailed(false);
    try {
      setFailed(!(await setUnlimitedAction(student, !enabled)));
    } catch {
      setFailed(true);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-5">
      <div className="flex items-center justify-between gap-4">
        <div>
          <h2 className="font-bold text-slate-900">Unlimited Device</h2>
          <p className="text-sm text-slate-600">{enabled ? "Jumlah perangkat tidak dibatasi." : "Maksimal 2 perangkat aktif."}</p>
        </div>
        <button type="button" role="switch" aria-label="Unlimited Device" aria-checked={enabled}
          disabled={busy} aria-busy={busy} onClick={toggle}
          className={`flex items-center gap-2 rounded-full px-4 py-2 text-sm font-bold text-white disabled:opacity-60 ${enabled ? "bg-blue-700" : "bg-slate-600"}`}>
          {busy ? <><span className="size-4 animate-spin rounded-full border-2 border-white border-t-transparent" />Menyimpan...</> : enabled ? "ON" : "OFF"}
        </button>
      </div>
      {failed && <p role="alert" className="mt-2 text-sm text-red-700">Perubahan belum terkonfirmasi. Muat ulang untuk memeriksa status.</p>}
    </section>
  );
}
