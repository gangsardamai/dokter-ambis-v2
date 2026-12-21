"use client";

import { useState } from "react";
import { setUnlimitedAction } from "./actions";

export function DeviceSwitch({ student, enabled, name }: { name: string; student: string; enabled: boolean }) {
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);

  async function toggle() {
    if (busy || !window.confirm(enabled
      ? name + " — Kembali ke batas 2 perangkat? Hanya dua perangkat terakhir aktif yang dipertahankan."
      : "Izinkan " + name + " menggunakan perangkat tanpa batas?")) return;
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
    <section className="col-span-2 rounded-xl border border-blue-100 bg-blue-50/60 px-3 py-2">
      <div className="flex items-center justify-between gap-4">
        <div>
          <h2 className="text-sm font-bold text-slate-900">Unlimited Device</h2>
          <p className="text-xs text-slate-600">{enabled ? "Tanpa batas perangkat" : "Maksimal 2 perangkat aktif."}</p>
        </div>
        <button type="button" role="switch" aria-label={"Unlimited Device " + name} aria-checked={enabled}
          disabled={busy} aria-busy={busy} onClick={toggle}
          className={`flex shrink-0 items-center gap-1.5 rounded-full px-2 py-1.5 text-xs font-bold text-white disabled:opacity-60 ${enabled ? "bg-blue-700" : "bg-slate-600"}`}>
          {busy ? <><span className="size-4 animate-spin rounded-full border-2 border-white border-t-transparent" />Menyimpan...</> : <><span aria-hidden="true" className={`size-4 rounded-full bg-white shadow-sm ${enabled ? "order-last" : ""}`} />{enabled ? "ON" : "OFF"}</>}
        </button>
      </div>
      {failed && <p role="alert" className="mt-2 text-sm text-red-700">Perubahan belum terkonfirmasi. Muat ulang untuk memeriksa status.</p>}
    </section>
  );
}
