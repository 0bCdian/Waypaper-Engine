import type { ImageHistoryEntry } from "../../electron/daemon-go-types";

const MS_PER_MINUTE = 60_000;
const MS_PER_DAY = 86_400_000;

type HistoryGroupLabel = "Today" | "Yesterday" | "Earlier";

interface HistoryGroup {
  label: HistoryGroupLabel;
  entries: ImageHistoryEntry[];
}

function calendarDaysAgo(date: Date, now: Date): number {
  const startOfDate = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  return Math.round((startOfToday.getTime() - startOfDate.getTime()) / MS_PER_DAY);
}

function groupLabel(date: Date, now: Date): HistoryGroupLabel {
  const daysAgo = calendarDaysAgo(date, now);
  if (daysAgo <= 0) return "Today";
  return daysAgo === 1 ? "Yesterday" : "Earlier";
}

export function groupHistoryByDay(entries: ImageHistoryEntry[], now: Date): HistoryGroup[] {
  const groups: HistoryGroup[] = [];
  for (const entry of entries) {
    const label = groupLabel(new Date(entry.set_at), now);
    const current = groups.at(-1);
    if (current?.label === label) current.entries.push(entry);
    else groups.push({ label, entries: [entry] });
  }
  return groups;
}

export function formatHistoryTime(setAt: string, now: Date): string {
  const date = new Date(setAt);
  const daysAgo = calendarDaysAgo(date, now);
  if (daysAgo >= 30) return date.toLocaleDateString();
  if (daysAgo >= 2) return `${daysAgo}d ago`;
  if (daysAgo === 1) {
    return date.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
  }
  const minutes = Math.floor((now.getTime() - date.getTime()) / MS_PER_MINUTE);
  if (minutes < 1) return "just now";
  if (minutes < 60) return `${minutes}m ago`;
  return `${Math.floor(minutes / 60)}h ago`;
}
