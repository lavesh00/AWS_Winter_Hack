import { useRef, type ReactNode } from "react";
import { useReducedMotion } from "framer-motion";

/** The primary call to action leans toward the pointer. One per page; it is a hint of where to press, not a trick. Fine pointers only. */
export function Magnetic({ children, strength = 0.28 }: { children: ReactNode; strength?: number }) {
  const ref = useRef<HTMLSpanElement>(null);
  const calm = useReducedMotion();
  const move = (e: React.PointerEvent) => {
    const el = ref.current; if (!el || calm || e.pointerType !== "mouse") return;
    const r = el.getBoundingClientRect();
    el.style.transform = `translate(${(e.clientX - (r.left + r.width / 2)) * strength}px, ${(e.clientY - (r.top + r.height / 2)) * strength}px)`;
  };
  const leave = () => { if (ref.current) ref.current.style.transform = ""; };
  return <span ref={ref} onPointerMove={move} onPointerLeave={leave} className="inline-flex transition-transform duration-300 ease-[cubic-bezier(.22,.8,.2,1)]">{children}</span>;
}
