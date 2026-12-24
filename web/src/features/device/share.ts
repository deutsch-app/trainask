export type Shared = "shared" | "copied" | "cancelled" | "failed";

/** The phone's share menu, otherwise the clipboard. Call it inside the tap. */
export async function share(text: string, url?: string): Promise<Shared> {
  if (typeof navigator.share === "function") {
    try { await navigator.share({ text, ...(url && { url }) }); return "shared"; } catch (e) { if ((e as Error).name === "AbortError") return "cancelled"; }
  }
  try { await navigator.clipboard.writeText(url ? `${text} ${url}` : text); return "copied"; } catch { return "failed"; }
}
