// Idempotent XP ledger. In production this is a DynamoDB transaction:
//   Put XPLEDGER#actionId/GRANT with attribute_not_exists(PK) + Update USER#sub xp ADD amount.
// Here the same contract is a Set check, so a replayed action grants 0.

export interface Grant {
  actionId: string;
  sub: string;
  amount: number;
  reason: string;
  at: string;
}

export interface LedgerState {
  grants: Record<string, Grant>; // keyed by actionId
}

export const emptyLedger = (): LedgerState => ({ grants: {} });

export function grant(
  state: LedgerState,
  g: Omit<Grant, "at">,
  now: string,
): { state: LedgerState; granted: number; duplicate: boolean } {
  if (g.amount <= 0) return { state, granted: 0, duplicate: false };
  if (state.grants[g.actionId]) return { state, granted: 0, duplicate: true };
  return {
    state: { grants: { ...state.grants, [g.actionId]: { ...g, at: now } } },
    granted: g.amount,
    duplicate: false,
  };
}

export const xpOf = (state: LedgerState, sub: string): number =>
  Object.values(state.grants).reduce((sum, g) => (g.sub === sub ? sum + g.amount : sum), 0);

export const duplicatesPrevented = (attempts: number, state: LedgerState): number =>
  Math.max(0, attempts - Object.keys(state.grants).length);
