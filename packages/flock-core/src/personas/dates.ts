// SPDX-License-Identifier: Apache-2.0

/**
 * Calendar days as whole numbers (days since 1970-01-01), so no code here reads a clock or a time zone.
 * Every persona lives in UTC: local time and epoch time are the same.
 */

export const DAY_MS = 86_400_000

export function isoToDay(iso: string): number {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso)
  if (!m) throw new Error(`Not a YYYY-MM-DD date: ${iso}`)
  const ms = Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]))
  return Math.round(ms / DAY_MS)
}

export function dayToIso(day: number): string {
  return new Date(day * DAY_MS).toISOString().slice(0, 10)
}

/** 0 = Monday ... 6 = Sunday. (1970-01-01 was a Thursday.) */
export const weekday = (day: number): number => (((day + 3) % 7) + 7) % 7

/** The Monday on or before `day`. */
export const mondayOf = (day: number): number => day - weekday(day)

/** Epoch ms for a minute of the day. */
export const atMinute = (day: number, minute: number): number => day * DAY_MS + Math.round(minute) * 60_000

/** The day a timestamp falls on. */
export const dayOfMs = (ms: number): number => Math.floor(ms / DAY_MS)
