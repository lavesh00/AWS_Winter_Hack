import { useSyncExternalStore } from "react";

/**
 * The family's own video, held only in this tab so the app can show a still and replay her voice at the moment a step was timed.
 * It is never uploaded, never written to storage, and is gone on reload. Picking a file here does not add a clip to the app.
 */
export interface LocalClip { url: string; name: string }

let current: LocalClip | null = null;
const subs = new Set<() => void>();
const emit = () => subs.forEach((f) => f());

export function setLocalClip(file: File | null): boolean {
  if (current) URL.revokeObjectURL(current.url);
  current = null;
  if (file && file.type.startsWith("video/")) current = { url: URL.createObjectURL(file), name: file.name };
  emit();
  return current !== null || file === null;
}

export function useLocalClip(): LocalClip | null {
  return useSyncExternalStore((f) => { subs.add(f); return () => { subs.delete(f); }; }, () => current, () => null);
}
