// Port of OpenIDEA src/platform/dateFormat.ts (default options: system locale, pretty formatting).

const pad = (n: number) => String(n).padStart(2, "0");

// Building an Intl.DateTimeFormat per row is slow; cache one per option set.
const formatters = new Map<string, Intl.DateTimeFormat>();
function formatter(options: Intl.DateTimeFormatOptions): Intl.DateTimeFormat {
  const key = JSON.stringify(options);
  let f = formatters.get(key);
  if (!f) formatters.set(key, (f = new Intl.DateTimeFormat(undefined, options)));
  return f;
}

export function formatTime(date: Date): string {
  return formatter({ hour: "2-digit", minute: "2-digit" }).format(date);
}

/** Numeric date and time in the system locale, e.g. "03/12/2026 22:52". */
export function formatDateTime(date: Date): string {
  return `${formatter({ year: "numeric", month: "2-digit", day: "2-digit" }).format(date)} ${formatTime(date)}`;
}

/**
 * Date column of the commit table, as OpenIDEA's `formatTimestamp` with pretty formatting:
 * "Moments ago", "N min ago", "Today 12:14", "Yesterday 09:30", else date + time.
 *
 * @param unixSeconds commit time from git (%at)
 * @param now         current time in ms, injected so the function stays pure and testable
 */
export function formatCommitDate(unixSeconds: number, now: number = Date.now()): string {
  const ms = unixSeconds * 1000;
  const date = new Date(ms);
  const diff = now - ms;
  const min = 60_000;
  if (diff >= 0 && diff < min) return "Moments ago";
  if (diff >= 0 && diff < 60 * min) return `${Math.floor(diff / min)} min ago`;
  // Calendar-day comparison, not a 24h window: 23:50 yesterday is "Yesterday", not "Today".
  if (date.toDateString() === new Date(now).toDateString()) return `Today ${formatTime(date)}`;
  if (date.toDateString() === new Date(now - 86_400_000).toDateString()) return `Yesterday ${formatTime(date)}`;
  return formatDateTime(date);
}

/** Full timestamp for the details pane. */
export function formatFullDate(unixSeconds: number): string {
  const d = new Date(unixSeconds * 1000);
  return `${formatDateTime(d)}:${pad(d.getSeconds())}`;
}
