import { useState, type ButtonHTMLAttributes } from "react";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";

const N = 9;

/** A .btn that throws a small burst of tadka sparks on hover or focus. */
export function SparkButton({ className = "", children, ...rest }: ButtonHTMLAttributes<HTMLButtonElement>) {
  const calm = useReducedMotion();
  const [burst, setBurst] = useState(0);
  const fire = () => { if (!calm) setBurst((b) => b + 1); };
  return (
    <span className="relative inline-flex">
      <button {...rest} className={`btn ${className}`} onMouseEnter={fire} onFocus={fire}>{children}</button>
      <AnimatePresence>
        {burst > 0 && (
          <span key={burst} aria-hidden="true" className="pointer-events-none absolute left-1/2 top-1/2">
            {Array.from({ length: N }, (_, i) => {
              const a = (i / N) * Math.PI * 2 + burst;
              const d = 34 + (i % 3) * 14;
              return (
                <motion.span key={i} className="absolute block h-1.5 w-1.5 rounded-full"
                  style={{ background: i % 2 ? "#f4be3a" : "#ee6a12", marginLeft: -3, marginTop: -3 }}
                  initial={{ x: 0, y: 0, opacity: 1, scale: 1 }}
                  animate={{ x: Math.cos(a) * d * 1.5, y: Math.sin(a) * d * 0.6 - 12, opacity: 0, scale: 0.3 }}
                  transition={{ duration: 0.7, ease: "easeOut" }} />
              );
            })}
          </span>
        )}
      </AnimatePresence>
    </span>
  );
}
