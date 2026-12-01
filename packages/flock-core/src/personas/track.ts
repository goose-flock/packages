// SPDX-License-Identifier: Apache-2.0

/**
 * Runr's track codec ("rd1"), the writing half, and a reader for tests. The format is Runr's own
 * (`src/engine/codec.ts`): column by column, deltas, zigzag, LEB128 varints, base64 text. Written here again
 * because this package cannot import an app. The Runr tests read the rows this makes, so a mismatch shows up there.
 */

export interface TrackPoint {
  timestamp: number
  lat: number
  lon: number
  accuracy: number | null
  altitude: number | null
  distanceM: number
  movingMs: number
  seg: number
  heartRate: number | null
  cadence: number | null
}

export const TRACK_CODEC = 'rd1'
const MAGIC = [0x52, 0x44, 0x01]

class Writer {
  bytes: number[] = []
  varint(n: number): void {
    let v = n
    while (v >= 0x80) {
      this.bytes.push((v % 0x80) | 0x80)
      v = Math.floor(v / 0x80)
    }
    this.bytes.push(v)
  }
  zigzag(n: number): void {
    this.varint(n >= 0 ? n * 2 : -n * 2 - 1)
  }
}

function column(w: Writer, values: number[]): void {
  let prev = 0
  for (const v of values) {
    w.zigzag(v - prev)
    prev = v
  }
}

function nullable(w: Writer, values: Array<number | null>): void {
  const bitmap = new Array<number>(Math.ceil(values.length / 8)).fill(0)
  values.forEach((v, i) => {
    if (v !== null) bitmap[i >> 3] |= 1 << (i & 7)
  })
  w.bytes.push(...bitmap)
  column(w, values.filter((v): v is number => v !== null))
}

const q = (v: number, scale: number): number => Math.round(v * scale)
const qn = (v: number | null, scale: number): number | null => (v === null ? null : Math.round(v * scale))

export function encodeTrack(track: TrackPoint[]): Uint8Array {
  const w = new Writer()
  w.bytes.push(...MAGIC)
  w.varint(track.length)
  column(w, track.map((p) => p.timestamp))
  column(w, track.map((p) => q(p.lat, 1e6)))
  column(w, track.map((p) => q(p.lon, 1e6)))
  nullable(w, track.map((p) => qn(p.accuracy, 10)))
  nullable(w, track.map((p) => qn(p.altitude, 10)))
  column(w, track.map((p) => q(p.distanceM, 100)))
  column(w, track.map((p) => p.timestamp - p.movingMs))
  column(w, track.map((p) => p.seg))
  nullable(w, track.map((p) => p.heartRate))
  nullable(w, track.map((p) => p.cadence))
  return Uint8Array.from(w.bytes)
}

const B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/'

function toBase64(bytes: Uint8Array): string {
  let out = ''
  for (let i = 0; i < bytes.length; i += 3) {
    const a = bytes[i]
    const b = i + 1 < bytes.length ? bytes[i + 1] : 0
    const c = i + 2 < bytes.length ? bytes[i + 2] : 0
    out += B64[a >> 2] + B64[((a & 3) << 4) | (b >> 4)]
    out += i + 1 < bytes.length ? B64[((b & 15) << 2) | (c >> 6)] : '='
    out += i + 2 < bytes.length ? B64[c & 63] : '='
  }
  return out
}

function fromBase64(text: string): Uint8Array {
  const clean = text.replace(/[^A-Za-z0-9+/]/g, '')
  const out: number[] = []
  for (let i = 0; i < clean.length; i += 4) {
    const n = [0, 1, 2, 3].map((k) => (i + k < clean.length ? B64.indexOf(clean[i + k]) : -1))
    out.push((n[0] << 2) | (n[1] >> 4))
    if (n[2] >= 0) out.push(((n[1] & 15) << 4) | (n[2] >> 2))
    if (n[3] >= 0) out.push(((n[2] & 3) << 6) | n[3])
  }
  return Uint8Array.from(out)
}

export const encodeTrackText = (track: TrackPoint[]): string => toBase64(encodeTrack(track))

/** Reads a track back (the same format). Used by the tests to check coordinates and distances. */
export function decodeTrackText(text: string): TrackPoint[] {
  const b = fromBase64(text)
  let pos = 0
  const byte = (): number => {
    if (pos >= b.length) throw new Error('Track data is truncated')
    return b[pos++]
  }
  const varint = (): number => {
    let result = 0
    let mul = 1
    for (;;) {
      const x = byte()
      result += (x & 0x7f) * mul
      if (x < 0x80) return result
      mul *= 0x80
    }
  }
  const zig = (): number => {
    const n = varint()
    return n % 2 === 0 ? n / 2 : -(n + 1) / 2
  }
  for (const m of MAGIC) if (byte() !== m) throw new Error('Not a Runr track (bad header)')
  const n = varint()
  const col = (count: number): number[] => {
    const out: number[] = []
    let prev = 0
    for (let i = 0; i < count; i++) {
      prev += zig()
      out.push(prev)
    }
    return out
  }
  const nul = (): Array<number | null> => {
    const bitmap: number[] = []
    for (let i = 0; i < Math.ceil(n / 8); i++) bitmap.push(byte())
    const present = (i: number): boolean => (bitmap[i >> 3] & (1 << (i & 7))) !== 0
    let count = 0
    for (let i = 0; i < n; i++) if (present(i)) count++
    const vals = col(count)
    let k = 0
    return Array.from({ length: n }, (_, i) => (present(i) ? vals[k++] : null))
  }
  const ts = col(n)
  const lat = col(n)
  const lon = col(n)
  const acc = nul()
  const alt = nul()
  const dist = col(n)
  const moving = col(n)
  const seg = col(n)
  const hr = nul()
  const cad = nul()
  return ts.map((t, i) => ({
    timestamp: t,
    lat: lat[i] / 1e6,
    lon: lon[i] / 1e6,
    accuracy: acc[i] === null ? null : (acc[i] as number) / 10,
    altitude: alt[i] === null ? null : (alt[i] as number) / 10,
    distanceM: dist[i] / 100,
    movingMs: t - moving[i],
    seg: seg[i],
    heartRate: hr[i],
    cadence: cad[i],
  }))
}
