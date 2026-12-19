import { useSound } from "../lib/sound";
import { useTheme } from "../lib/theme";

const btn = "inline-flex h-11 w-11 items-center justify-center rounded-full border-2 border-kadhai/30 text-kadhai transition-colors hover:border-kadhai aria-pressed:bg-kadhai aria-pressed:text-kohra";

/** Two quiet switches. Sound is off until you turn it on; night is the same kitchen after dark. */
export function NavToggles() {
  const [sound, toggleSound] = useSound();
  const [theme, toggleTheme] = useTheme();
  return (
    <div className="flex items-center gap-1.5">
      <button type="button" className={btn} aria-pressed={sound} onClick={toggleSound} aria-label={sound ? "Sound on. Turn kitchen sounds off" : "Sound off. Turn kitchen sounds on"} title="Kitchen sounds">
        <svg aria-hidden="true" viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <path d="M4 9v6h4l5 4V5L8 9z" />{sound ? <><path d="M16.5 8.5a5 5 0 0 1 0 7" /><path d="M19 6a8.5 8.5 0 0 1 0 12" /></> : <path d="M17 9l5 6M22 9l-5 6" />}
        </svg>
      </button>
      <button type="button" className={btn} aria-pressed={theme === "night"} onClick={toggleTheme} aria-label={theme === "night" ? "Night kitchen on. Switch to day" : "Day kitchen on. Switch to night"} title="Raat ki rasoi">
        <svg aria-hidden="true" viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          {theme === "night" ? <><circle cx="12" cy="12" r="4" /><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" /></> : <path d="M20 14.5A8 8 0 0 1 9.5 4 8 8 0 1 0 20 14.5z" />}
        </svg>
      </button>
    </div>
  );
}
