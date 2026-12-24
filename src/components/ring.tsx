"use client";
import { motion } from "framer-motion";
import { Count } from "./fx";

/** Anello del voto. Il numero è sempre scritto: il colore non dice niente da solo. */
export function Ring({ score, size, provisional = false, label = "Success score" }: { score: number; size: number; provisional?: boolean; label?: string }) {
  const w = size > 60 ? 7 : 4, r = (size - w) / 2, c = 2 * Math.PI * r;
  return (
    <span className="relative inline-grid shrink-0 place-items-center" style={{ width: size, height: size }} title={`${label} ${score} out of 100${provisional ? ". Provisional: growth is not known yet" : ""}`}>
      <svg width={size} height={size} className="absolute inset-0 -rotate-90" aria-hidden="true"><circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="var(--color-raise)" strokeWidth={w} />
        <motion.circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="var(--color-accent)" strokeWidth={w} strokeLinecap="round" strokeDasharray={c} strokeOpacity={provisional ? 0.45 : 1} initial={{ strokeDashoffset: c }} animate={{ strokeDashoffset: c * (1 - score / 100) }} transition={{ duration: 1, ease: [0.2, 0.8, 0.3, 1] }} /></svg>
      <b className="num font-semibold tracking-tight" style={{ fontSize: size * 0.34 }}><Count value={score} format={(v) => String(Math.round(v))} />{provisional && <span aria-hidden="true" className="text-soft">*</span>}</b>
    </span>
  );
}
