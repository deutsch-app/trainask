// Short messages. Callable from anywhere, also from the engines; drawn by Toast.tsx.

import { create } from "zustand";

export type ToastLevel = "good" | "warn" | "bad";
/** A button in the message. */
export interface ToastAction { label: string; run: () => void }
export interface ToastMessage { id: number; text: string; level: ToastLevel; action: ToastAction | null }
export const useToast = create<{ message: ToastMessage | null }>()(() => ({ message: null }));

let timer: ReturnType<typeof setTimeout> | undefined, count = 0;
/** A tiny vibration on Android phones. Browsers only allow it after a tap. */
export const buzz = (pattern: number | number[] = 8): void => { if (navigator.userActivation?.hasBeenActive === false) return; try { navigator.vibrate?.(pattern); } catch { /* not allowed */ } };

export function toast(text: string, level: ToastLevel = "good", action: ToastAction | null = null): void {
  clearTimeout(timer);
  useToast.setState({ message: { id: ++count, text, level, action } });
  buzz(level === "bad" ? [60, 80, 60] : 20);
  timer = setTimeout(hideToast, level === "bad" ? 9000 : 6000);
}
export function hideToast(): void {
  clearTimeout(timer);
  useToast.setState({ message: null });
}
