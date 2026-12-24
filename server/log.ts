// The only place that writes to the server's log. Never what people ask, places, keys or addresses:
// a fixed word, numbers and kinds of errors. The types see to that as far as they can.

/** log("AI", { tokens: 812 }) -> "AI tokens=812" */
export function log(what: string, numbers: Record<string, number | null> = {}): void {
  console.log([what, ...Object.entries(numbers).map(([k, v]) => `${k}=${v ?? "?"}`)].join(" "));
}
/** An error, by its kind only: its text may repeat what was asked. */
export function logError(where: string, e: unknown): void {
  console.error(`${where}: ${kindOf(e)}`);
}
/** "TypeError", "PlannerError 503", "TimeoutError" */
export function kindOf(e: unknown): string {
  if (!(e instanceof Error)) return "unknown error";
  const status = "status" in e && typeof e.status === "number" ? ` ${e.status}` : "";
  return `${/^\w{1,40}$/.test(e.name) ? e.name : "Error"}${status}`;
}
