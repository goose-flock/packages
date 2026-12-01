// SPDX-License-Identifier: Apache-2.0

/**
 * Runr rows: shoes, runs (with summary, splits and a short track) and settings. Shapes follow Runr's
 * `src/data/schema.ts` (version 3) and its `RunSummary` and `Split` types.
 *
 * Places: every route is a closed 16-sided loop in open sea within a few kilometres of latitude 0.5, longitude 0.5,
 * as Runr's own test traces are. No route follows a real street. Tracks hold about 25 points (Runr itself keeps
 * one a second) so that two years of runs stay small.
 */
import { atMinute } from './dates.js'
import { clamp, idMaker, rise, row, type GenCtx } from './context.js'
import type { RunKind } from './people.js'
import { round } from './rng.js'
import { encodeTrackText, TRACK_CODEC, type TrackPoint } from './track.js'
import type { AppRows, Json, PersonaRow } from './types.js'

const COS = [1, 0.92388, 0.70711, 0.38268, 0, -0.38268, -0.70711, -0.92388, -1, -0.92388, -0.70711, -0.38268, 0, 0.38268, 0.70711, 0.92388]
const SIN = [0, 0.38268, 0.70711, 0.92388, 1, 0.92388, 0.70711, 0.38268, 0, -0.38268, -0.70711, -0.92388, -1, -0.92388, -0.70711, -0.38268]
const M_PER_DEG = 111_320

const EFFORT_TARGETS_M = [1000, 1609.344, 3000, 5000, 10000, 21097.5, 42195]

type Kind = RunKind | 'race'
const PACE_MUL: Record<Kind, number> = { recovery: 1.1, easy: 1, long: 1.05, tempo: 0.87, intervals: 0.9, race: 0.85 }
const HR_FRAC: Record<Kind, number> = { recovery: 0.66, easy: 0.72, long: 0.75, tempo: 0.86, intervals: 0.84, race: 0.9 }

const SHOE_NAMES = ['Daily Mile 2', 'Road Cruiser', 'Tempo Trainer', 'Trail Grip', 'Long Haul', 'Race Flat', 'Easy Mile', 'Ridge Runner']
const NOTES = ['Windy out on the loop.', 'Legs felt heavy.', 'Easy and relaxed.', 'Warm, took water along.', 'Good rhythm all the way.', 'Started too fast.']

export interface RunInfo {
  id: string
  day: number
  distanceM: number
  movingMs: number
  kind: Kind
}

interface Split {
  index: number
  distanceM: number
  durationMs: number
  paceSecPerKm: number | null
  endMovingMs: number
  endDistanceM: number
  partial: boolean
}

function metForSpeedKph(kph: number): number {
  if (kph <= 8) return 8.3
  if (kph < 8.8) return 9
  if (kph < 9.8) return 9.8
  if (kph < 10.9) return 10.5
  if (kph < 11.7) return 11
  if (kph < 12.5) return 11.5
  if (kph < 13.4) return 11.8
  return 12.3
}
const calories = (distanceM: number, movingMs: number, kg: number): number => {
  const hours = movingMs / 3_600_000
  return Math.round(metForSpeedKph(distanceM / 1000 / hours) * kg * hours)
}

/** Fastest stretch of each target distance, from the track points (Runr's own method). */
function bestEfforts(track: TrackPoint[]): Json[] {
  if (track.length < 2) return []
  const total = track[track.length - 1].distanceM
  const timeAt = (d: number, from: { i: number }): number => {
    let i = from.i
    while (i < track.length - 1 && track[i + 1].distanceM < d) i++
    from.i = i
    const a = track[i]
    const b = track[Math.min(i + 1, track.length - 1)]
    if (b.distanceM <= a.distanceM) return a.movingMs
    return a.movingMs + ((d - a.distanceM) / (b.distanceM - a.distanceM)) * (b.movingMs - a.movingMs)
  }
  const out: Json[] = []
  for (const target of EFFORT_TARGETS_M) {
    if (total < target - 1e-6) continue
    let best: { distanceM: number; durationMs: number; startDistanceM: number } | null = null
    const from = { i: 0 }
    for (const end of track) {
      if (end.distanceM < target) continue
      const startD = end.distanceM - target
      const dur = end.movingMs - timeAt(startD, from)
      if (dur > 0 && (!best || dur < best.durationMs)) best = { distanceM: target, durationMs: Math.round(dur), startDistanceM: round(startD, 1) }
    }
    if (best) out.push(best)
  }
  return out
}

/** A triangle wave: 0 at 0, 1 at 0.5, 0 at 1. */
const tri = (x: number): number => 1 - Math.abs(2 * (x - Math.floor(x)) - 1)

export function genRunr(c: GenCtx): { rows: AppRows; runs: RunInfo[] } {
  const sp = c.spec.runr
  const r = c.rng('runr')
  const nextRun = idMaker('u')
  const weightEnd = c.spec.profile.endWeightKg

  // Shoes: one after another, each for an equal share of the two years.
  const shoeRows: PersonaRow[] = []
  const shoeIds: string[] = []
  const shoeSpan = c.days / sp.shoes
  for (let s = 0; s < sp.shoes; s++) {
    const id = `h${s}`
    shoeIds.push(id)
    const last = s === sp.shoes - 1
    const retired = last ? undefined : atMinute(c.day0 + Math.round(shoeSpan * (s + 1)), 20 * 60)
    shoeRows.push(
      row(retired ?? atMinute(c.day0 + 1, 9 * 60), {
        id, name: SHOE_NAMES[(s + c.spec.id.charCodeAt(2)) % SHOE_NAMES.length], retire_after_m: 800_000,
        start_distance_m: s === 0 && sp.shoes > 1 ? r.int(0, 3) * 50_000 : undefined,
        is_default: last ? 1 : 0, is_favorite: s === 0 ? 1 : 0, retired_at: retired,
      }),
    )
  }

  // Race days: the weekend day nearest each evenly spaced spot, away from gaps.
  const raceDays = new Map<number, [string, number]>()
  sp.races.forEach(([name, km], k) => {
    let d = Math.round((c.days * (k + 1)) / (sp.races.length + 1))
    for (let tries = 0; tries < 30; tries++) {
      const wd = (((c.day0 + d + 3) % 7) + 7) % 7
      if (wd === 6 && !c.gapAt(d) && !c.gapAt(d - 7) && !raceDays.has(d)) break
      d += wd === 6 ? 7 : 1
    }
    if (d < c.days) raceDays.set(d, [name, km])
  })

  const runs: PersonaRow[] = []
  const infos: RunInfo[] = []
  const planByDay = new Map<number, RunKind>(sp.plan)
  const bestSoFar = new Map<number, number>()
  let carry: RunKind | null = null
  let longCount = 0
  const km = (a: number, b: number): number => a + (b - a) * r.next()

  for (let i = sp.startOffset; i < c.days; i++) {
    const wd = (((c.day0 + i + 3) % 7) + 7) % 7
    const race = raceDays.get(i)
    let kind: Kind | null = race ? 'race' : (planByDay.get(wd) ?? null)
    if (!kind && carry) kind = carry
    if (!kind) continue
    const wasCarry = !planByDay.has(wd) && carry !== null && !race
    carry = null
    const gap = c.gapAt(i)
    let p = sp.adherence
    if (gap === 'illness' || gap === 'injury') p = 0
    else if (gap === 'travel') p = sp.adherence * 0.5
    if (race && !gap) p = 1
    if (!r.chance(p)) {
      if (kind !== 'race' && !wasCarry && gap === null && r.chance(0.35)) carry = kind
      continue
    }

    const week = Math.floor((i - sp.startOffset) / 7)
    // Distance.
    let distKm: number
    if (kind === 'race') distKm = race![1] * (1 + r.range(0.001, 0.008))
    else if (kind === 'long') {
      const q = (longCount % 16) / 15
      longCount++
      const trend = 0.85 + 0.15 * Math.min(1, week / 40)
      const cut = week % 4 === 3 ? 0.7 : 1
      distKm = (sp.longKm[0] + (sp.longKm[1] - sp.longKm[0]) * clamp(0.25 + 0.75 * q, 0, 1)) * trend * cut * (1 + r.gauss() * 0.02)
    } else if (kind === 'recovery') distKm = km(sp.easyKm[0] * 0.7, sp.easyKm[0] * 1.05)
    else if (kind === 'tempo') distKm = km(sp.easyKm[0] * 0.9, (sp.easyKm[0] + sp.easyKm[1]) / 2)
    else if (kind === 'intervals') distKm = km(sp.easyKm[0] * 0.8, sp.easyKm[0] * 1.15)
    else distKm = km(sp.easyKm[0], sp.easyKm[1])
    if (gap === 'travel') distKm *= 0.8
    distKm = Math.max(1.2, distKm)

    // Pace.
    const since = c.daysSinceGap(i)
    const detrain = since && since.days < 21 && since.kind !== 'travel' ? 1.04 : 1
    const improve = (sp.improve * rise(i, 250)) / 0.745
    const easy = sp.easyPace * (1 - improve) * detrain
    const hills = 1 + 0.0012 * sp.climbPerKm
    const dayPace = easy * PACE_MUL[kind] * hills * (1 + r.gauss() * 0.02)

    // Splits, one per km, then the leftover metres.
    const rawM = Math.round(distKm * 1000 + r.range(-4, 4))
    const full = Math.floor(rawM / 1000)
    // Runr drops a leftover under 100 m from the splits, and the distance goes with it.
    const rest = rawM - full * 1000 >= 100 ? rawM - full * 1000 : 0
    const totalM = full * 1000 + rest
    const splits: Split[] = []
    let movingMs = 0
    let dist = 0
    const nSplits = full + (rest > 0 ? 1 : 0)
    let walk = 0
    for (let s = 0; s < nSplits; s++) {
      const partial = s === full
      const lenM = partial ? rest : 1000
      let shape = 1 + r.gauss() * 0.012
      if (kind === 'intervals') shape *= s % 2 === 0 ? 0.93 : 1.06
      else if (kind === 'tempo') shape *= s === 0 ? 1.04 : 0.995
      else if (kind === 'long' || kind === 'race') shape *= 1 + 0.0015 * s
      if (sp.climbPerKm > 20) {
        walk = clamp(walk + r.gauss() * 0.02, -0.07, 0.09)
        shape *= 1 + walk
      }
      const ms = Math.round(dayPace * shape * lenM)
      movingMs += ms
      dist += lenM
      splits.push({
        index: s + 1, distanceM: lenM, durationMs: ms, paceSecPerKm: round(ms / lenM, 1), endMovingMs: movingMs, endDistanceM: dist, partial,
      })
    }

    // Time on the clock: a few runs include a stop at a crossing.
    const pausedMs = r.chance(0.3) ? r.int(8, 70) * 1000 : 0
    const hour = sp.startMinute + r.int(-30, 30) + (wd >= 5 ? 45 : 0)
    const startedAt = atMinute(c.day0 + i, hour)
    const elapsedMs = movingMs + pausedMs
    const endedAt = startedAt + elapsedMs
    const manual = kind !== 'race' && r.chance(0.07)

    // Climb.
    const gain = round(sp.climbPerKm * distKm * r.range(0.7, 1.3), 0)
    const loss = Math.max(0, Math.round(gain * r.range(0.97, 1.03)))
    const hasHr = sp.hr && !manual
    const avgHr = hasHr ? Math.round(sp.maxHr * HR_FRAC[kind] * (1 + r.gauss() * 0.015)) : null
    const maxHr = avgHr !== null ? Math.min(sp.maxHr + 3, avgHr + r.int(10, 24)) : null
    const cadence = manual ? null : Math.round(clamp(170 + (360 - dayPace) * 0.06 + r.gauss() * 2, 150, 190))
    const weightKg = c.weightAt(i)
    const kcal = calories(totalM, movingMs, weightKg)
    const id = nextRun()

    let track: TrackPoint[] = []
    let summaryEfforts: Json[] = []
    let minAlt: number | null = null
    let maxAlt: number | null = null
    if (!manual) {
      // A closed loop of 16 straight legs; the track samples it by time.
      const k0 = r.int(0, 15)
      const lat0 = 0.5 + r.range(-0.02, 0.02)
      const lon0 = 0.5 + r.range(-0.02, 0.02)
      const leg = totalM / 16
      const vx: number[] = [0]
      const vy: number[] = [0]
      for (let k = 0; k < 16; k++) {
        vx.push(vx[k] + SIN[(k + k0) % 16] * leg)
        vy.push(vy[k] + COS[(k + k0) % 16] * leg)
      }
      const where = (d: number): [number, number] => {
        const k = Math.min(15, Math.floor(d / leg))
        const f = (d - k * leg) / leg
        return [lat0 + (vy[k] + (vy[k + 1] - vy[k]) * f) / M_PER_DEG, lon0 + (vx[k] + (vx[k + 1] - vx[k]) * f) / M_PER_DEG]
      }
      const distAt = (ms: number): number => {
        let prevMs = 0
        let prevD = 0
        for (const s of splits) {
          if (ms <= s.endMovingMs) return prevD + ((ms - prevMs) / (s.endMovingMs - prevMs)) * (s.endDistanceM - prevD)
          prevMs = s.endMovingMs
          prevD = s.endDistanceM
        }
        return totalM
      }
      const hills2 = Math.max(1, Math.round(gain / 45))
      const base = r.range(2, 30)
      const altAt = (d: number): number => base + (gain / hills2) * tri(((d / totalM) * hills2) % 1)
      const dt = Math.max(10_000, Math.ceil(movingMs / 24 / 1000) * 1000)
      const pauseAtMs = pausedMs > 0 ? Math.round(movingMs * r.range(0.35, 0.7)) : -1
      const stamps: number[] = []
      for (let m = 0; m < movingMs; m += dt) stamps.push(m)
      stamps.push(movingMs)
      track = stamps.map((m) => {
        const d = distAt(m)
        const [lat, lon] = where(d)
        const after = pauseAtMs >= 0 && m >= pauseAtMs
        const alt = altAt(d)
        minAlt = minAlt === null ? alt : Math.min(minAlt, alt)
        maxAlt = maxAlt === null ? alt : Math.max(maxAlt, alt)
        return {
          timestamp: startedAt + m + (after ? pausedMs : 0),
          lat: round(lat + r.range(-0.00002, 0.00002), 6), lon: round(lon + r.range(-0.00002, 0.00002), 6),
          accuracy: round(r.range(3.5, 9), 1), altitude: round(alt, 1), distanceM: round(d, 2), movingMs: m,
          seg: after ? 1 : 0, heartRate: avgHr !== null ? Math.round(avgHr * (0.94 + 0.1 * (m / movingMs)) + r.gauss() * 2) : null, cadence: null,
        }
      })
      // Keep an effort only where it beats the best so far: the personal-best list reads the same, and the file stays small.
      summaryEfforts = bestEfforts(track).filter((e) => {
        const eff = e as { distanceM: number; durationMs: number }
        const prev = bestSoFar.get(eff.distanceM)
        if (prev !== undefined && prev <= eff.durationMs) return false
        bestSoFar.set(eff.distanceM, eff.durationMs)
        return true
      })
    }

    const finishedAvgHr = manual ? null : avgHr
    const summary: Record<string, Json> = {
      v: 1, startedAt, endedAt, elapsedMs, movingMs, pausedMs, distanceM: totalM,
      avgPaceSecPerKm: round(movingMs / totalM, 2), avgSpeedMps: round(totalM / (movingMs / 1000), 2),
      elevationGainM: manual ? 0 : gain, elevationLossM: manual ? 0 : loss,
      minAltitudeM: minAlt === null ? null : Math.round(minAlt), maxAltitudeM: maxAlt === null ? null : Math.round(maxAlt),
      avgHeartRate: finishedAvgHr, maxHeartRate: manual ? null : maxHr, avgCadence: cadence,
      caloriesKcal: manual ? null : kcal, calorieWeightKg: manual ? 70 : weightKg, calorieUsedDefaultWeight: manual,
      splitDistanceM: 1000, bestEfforts: summaryEfforts, laps: [],
      quality: manual
        ? { acceptedFixes: 0, rejectedFixes: 0, rejectionCounts: { 'low-accuracy': 0, 'impossible-speed': 0, duplicate: 0, stale: 0 }, gaps: [], gapMs: 0, autoPauses: 0, segments: 1 }
        : {
            acceptedFixes: Math.round(movingMs / 1000), rejectedFixes: r.int(0, 12),
            rejectionCounts: { 'low-accuracy': r.int(0, 8), 'impossible-speed': 0, duplicate: r.int(0, 3), stale: r.int(0, 2) },
            gaps: [], gapMs: 0, autoPauses: pausedMs > 0 ? 1 : 0, segments: pausedMs > 0 ? 2 : 1,
          },
    }

    // The shoe worn: the one for this part of the two years.
    const shoe = shoeIds[Math.min(sp.shoes - 1, Math.floor(i / shoeSpan))]
    const feel = r.weighted<string>([['right', 0.72], ['too_easy', 0.12], ['too_hard', kind === 'race' || kind === 'tempo' ? 0.3 : 0.14]])
    runs.push(
      row(endedAt, {
        id, name: race ? race[0] : undefined, source: manual ? 'manual' : 'recorded', started_at: startedAt, ended_at: endedAt,
        elapsed_ms: elapsedMs, moving_ms: movingMs, distance_m: totalM, avg_pace_s_km: round(movingMs / totalM, 2),
        elevation_gain_m: manual ? 0 : gain, elevation_loss_m: manual ? 0 : loss, calories_kcal: manual ? undefined : kcal,
        avg_hr: finishedAvgHr ?? undefined, sample_count: track.length,
        samples: track.length ? encodeTrackText(track) : undefined, samples_codec: track.length ? TRACK_CODEC : undefined,
        summary, splits: manual ? [] : (splits as unknown as Json), shoe_id: shoe,
        notes: r.chance(0.05) ? r.pick(NOTES) : undefined, feel, rpe: r.chance(0.6) ? clamp(Math.round(4 + (PACE_MUL[kind] < 0.95 ? 3 : kind === 'long' ? 2 : 0) + r.gauss()), 2, 10) : undefined,
        report_state: manual ? 'none' : 'sent',
      }),
    )
    infos.push({ id, day: i, distanceM: totalM, movingMs, kind })
  }

  const at1 = c.day0 * 86_400_000 + 86_400_000
  const setting = [
    row(at1, { id: 'units', value: 'km' }),
    row(at1, { id: 'weightKg', value: round(weightEnd, 1) }),
    row(at1, { id: 'privacyZoneM', value: 200 }),
    row(at1, { id: 'reportToRepr', value: true }),
  ]
  if (sp.hr) setting.push(row(at1, { id: 'maxHeartRate', value: sp.maxHr }))
  return { rows: { shoe: shoeRows, run: runs, setting }, runs: infos }
}
