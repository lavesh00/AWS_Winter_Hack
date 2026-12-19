/** "Thoda Sa" with a katori that tips a drop in when you hover. The drop is the whole animation: it says "a little". */
export function Wordmark() {
  return (
    <span className="group relative inline-flex items-center gap-2 leading-none">
      <svg aria-hidden="true" viewBox="0 0 40 36" className="h-8 w-9 overflow-visible">
        <path d="M5 14Q6 32 20 33Q34 32 35 14Z" fill="var(--color-gajar)" stroke="var(--color-kadhai)" strokeWidth="2.4" strokeLinejoin="round" />
        <ellipse cx="20" cy="14" rx="15" ry="3.6" fill="var(--color-kohra)" stroke="var(--color-kadhai)" strokeWidth="2.4" />
        <ellipse className="opacity-0 group-hover:animate-[drop_.9s_var(--ease-pour)_infinite]" cx="20" cy="-6" rx="2.2" ry="3.2" fill="var(--color-gajar)" stroke="var(--color-kadhai)" strokeWidth="1.4" />
      </svg>
      <span className="aside text-[1.7rem] tracking-tight text-kadhai">Thoda Sa</span>
      <span className="deva hidden text-lg text-kadhai-soft sm:inline lg:hidden 2xl:inline" lang="hi">थोड़ा सा</span>
      <style>{`@keyframes drop{0%{transform:translateY(0);opacity:0}15%{opacity:1}100%{transform:translateY(20px);opacity:0}}`}</style>
    </span>
  );
}
