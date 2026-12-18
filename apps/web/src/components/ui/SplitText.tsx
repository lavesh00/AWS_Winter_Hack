import { motion, useReducedMotion } from "framer-motion";

/** Words rise out of a mask, one after the other. Headlines only: it is a reveal, not decoration, because it sets the reading order. */
export function SplitText({ text, className = "", delay = 0, as: Tag = "span" }: { text: string; className?: string; delay?: number; as?: "span" | "h1" | "h2" }) {
  const calm = useReducedMotion();
  const words = text.split(" ");
  return (
    <Tag className={className} aria-label={text}>
      {words.map((w, i) => (
        <span key={i} aria-hidden="true" className="inline-block overflow-hidden pb-[0.12em] align-bottom">
          <motion.span className="inline-block" initial={calm ? false : { y: "110%" }} whileInView={{ y: 0 }} viewport={{ once: true }}
            transition={{ delay: delay + i * 0.07, duration: 0.8, ease: [0.22, 0.8, 0.2, 1] }}>{w}{i < words.length - 1 ? " " : ""}</motion.span>
        </span>
      ))}
    </Tag>
  );
}
