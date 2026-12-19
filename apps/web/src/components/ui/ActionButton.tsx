import type { ButtonHTMLAttributes } from "react";

type Props = ButtonHTMLAttributes<HTMLButtonElement> & {
  /** This button's own action is running: show `pendingLabel` and a spinner. */
  pending?: boolean;
  /** Some action on this screen is running: this button does nothing until it ends. */
  busy?: boolean;
  pendingLabel?: string;
};

/**
 * A `.btn` that says what it is doing. While its own action runs it shows `pendingLabel`; while any other action on the screen
 * runs it is inert. It uses aria-disabled rather than `disabled` for that, so a keyboard user does not lose their place when the
 * button they just pressed switches off, and a screen reader hears "busy".
 */
export function ActionButton({ pending = false, busy = false, pendingLabel = "Working...", disabled, className = "", onClick, children, ...rest }: Props) {
  const inert = pending || busy;
  return (
    <button type="button" {...rest} className={`${className}${pending ? " is-pending" : ""}`} disabled={disabled}
      aria-disabled={inert || undefined} aria-busy={pending || undefined}
      onClick={(e) => { if (inert) { e.preventDefault(); return; } onClick?.(e); }}>
      {pending ? <><span className="spinner" aria-hidden="true" />{pendingLabel}</> : children}
    </button>
  );
}
