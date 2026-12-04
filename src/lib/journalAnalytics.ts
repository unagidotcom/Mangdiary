/// <reference lib="es2022.intl" />

import { isoToday } from "./date";
import type { JournalEntry } from "../types";

export type EntryFilter = "daily" | "weekly" | "monthly";
export type RangeEntry = Pick<JournalEntry, "id" | "entry_date" | "entry_index" | "content" | "summary" | "mood" | "themes">;

export function entryFilterStartDate(filter: EntryFilter, today = isoToday()) {
  const start = new Date(`${today}T12:00:00`);
  const days = filter === "monthly" ? 30 : filter === "weekly" ? 7 : 1;
  start.setDate(start.getDate() - (days - 1));
  return isoToday(start);
}

export function isEntryInFilter(entryDate: string, filter: EntryFilter, today = isoToday()) {
  return entryDate >= entryFilterStartDate(filter, today) && entryDate <= today;
}

const words = typeof Intl.Segmenter === "function" ? new Intl.Segmenter(undefined, { granularity: "word" }) : null;

function wordCount(text: string) {
  if (!words) return text.trim().split(/\s+/).filter(Boolean).length;
  let count = 0;
  for (const word of words.segment(text)) if (word.isWordLike) count += 1;
  return count;
}

function rankTags(entries: string[][]) {
  const counts = new Map<string, { label: string; count: number }>();
  for (const tags of entries) {
    const seen = new Set<string>();
    for (const text of tags) {
      const label = text.trim().replace(/\s+/g, " ");
      const key = label.toLocaleLowerCase();
      if (!key || seen.has(key)) continue;
      seen.add(key);
      const item = counts.get(key);
      if (item) item.count += 1;
      else counts.set(key, { label, count: 1 });
    }
  }
  return [...counts.values()].sort((a, b) => b.count - a.count || a.label.localeCompare(b.label));
}

export function buildRangeAnalytics(entries: RangeEntry[], start: string, end: string) {
  const written = entries.filter((entry) => entry.entry_date >= start && entry.entry_date <= end && entry.content.trim());
  const countByDay = new Map<string, number>();
  let totalWords = 0;
  for (const entry of written) {
    totalWords += wordCount(entry.content);
    countByDay.set(entry.entry_date, (countByDay.get(entry.entry_date) ?? 0) + 1);
  }
  const activity: { date: string; count: number }[] = [];
  for (const day = new Date(`${start}T12:00:00`); isoToday(day) <= end; day.setDate(day.getDate() + 1)) {
    const date = isoToday(day);
    activity.push({ date, count: countByDay.get(date) ?? 0 });
  }
  return {
    entries: written.length,
    activeDays: countByDay.size,
    totalWords,
    averageWords: written.length ? Math.round(totalWords / written.length) : 0,
    activity,
    topThemes: rankTags(written.map((entry) => entry.themes ?? [])).slice(0, 4),
    topMoods: rankTags(written.map((entry) => entry.mood ? [entry.mood] : [])).slice(0, 3),
  };
}

export type RangeAnalytics = ReturnType<typeof buildRangeAnalytics>;
