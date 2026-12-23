"use client";
import { motion, useAnimationFrame, useMotionValue, useReducedMotion, useTransform } from "framer-motion";

/** Testo con un riflesso che lo attraversa di continuo da sinistra a destra. */
export function ShinyText({ text, speed = 3, color = "#64CEFB", shine = "#ffffff", spread = 100, className = "" }: { text: string; speed?: number; color?: string; shine?: string; spread?: number; className?: string }) {
  const still = useReducedMotion();
  const progress = useMotionValue(0);
  useAnimationFrame((time) => { if (!still) progress.set(((time / 1000) % speed) / speed); });
  // Lo sfondo è largo il doppio del testo: tra 150% e -50% il riflesso entra da sinistra ed esce a destra senza stacchi.
  const backgroundPosition = useTransform(progress, (p) => `${150 - p * 200}% center`);
  return (
    <motion.span className={`inline-block ${className}`} style={{
      backgroundImage: `linear-gradient(${spread}deg, ${color} 0%, ${color} 35%, ${shine} 50%, ${color} 65%, ${color} 100%)`,
      backgroundSize: "200% auto", backgroundPosition, WebkitBackgroundClip: "text", backgroundClip: "text", WebkitTextFillColor: "transparent", color: "transparent",
    }}>{text}</motion.span>
  );
}
