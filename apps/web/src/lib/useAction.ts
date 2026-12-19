import { createContext, useContext, useState } from "react";
import { createSingleFlight, type Run } from "./singleFlight";

export interface ActionState { pending: string | null; busy: boolean; run: Run }

/**
 * `run(key, fn)` runs one action at a time. While it runs, `pending` is its key and `busy` is true, so buttons can show
 * "Working..." and every other button on the screen can switch off. A second `run` during that time does nothing.
 */
export function useAction(): ActionState {
  const [pending, setPending] = useState<string | null>(null);
  const [run] = useState<Run>(() => createSingleFlight(setPending));
  return { pending, busy: pending !== null, run };
}

/**
 * A screen that owns an action state wraps its page in `<ActionContext.Provider value={action}>`. Components inside it (Add choice,
 * Suggestions, Dadi Approval) call `useScopedAction()` and so take turns with the screen's own buttons: they all change the same
 * recipe, so a second one must not start while the first is still being written. Used on its own, a component gets a private one.
 */
export const ActionContext = createContext<ActionState | null>(null);
export function useScopedAction(): ActionState {
  const own = useAction();
  return useContext(ActionContext) ?? own;
}
