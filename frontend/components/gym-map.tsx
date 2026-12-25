'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import { ArrowLeft, Lock } from 'lucide-react'
import type { GymSpot } from '@/lib/academy-data'
import type { GymWorld } from '@/lib/gym-worlds'
import { LogoMark, PixelButton, Tag } from '@/components/kit'

/* ------------------------------------------------------------------ */
/* Spots: one gym house per GYMS entry, then the Championship manor    */
/* ------------------------------------------------------------------ */

interface VillageSpotDef {
  n: number
  boss: boolean
  id: string
  number: string
  title: string
  tagline: string
  requires: string[]
  hasRound: boolean
  gym?: GymSpot
}

function buildSpots(gymCount: number, world: GymWorld): VillageSpotDef[] {
  const houses = world.gyms.filter((g) => g.kind === 'house')
  const manor = world.gyms.find((g) => g.kind === 'manor')
  const count = Math.max(1, Math.min(30, Math.floor(gymCount)))
  const rendered = houses.slice(0, count).map((g) => g.id)

  const spots: VillageSpotDef[] = []
  for (let n = 0; n < count; n++) {
    const gym = houses[n]
    if (gym) {
      spots.push({
        n,
        boss: false,
        id: gym.id,
        number: gym.number,
        title: gym.title,
        tagline: gym.tagline,
        requires: gym.requires.filter((r) => rendered.includes(r)),
        hasRound: Boolean(world.rounds[gym.id]),
        gym,
      })
    } else {
      spots.push({
        n,
        boss: false,
        id: `house-${n + 1}`,
        number: String(n + 1).padStart(2, '0'),
        title: `House ${n + 1}`,
        tagline: 'Sage is still scripting this one.',
        requires: [],
        hasRound: false,
      })
    }
  }
  if (manor) {
    spots.push({
      n: count,
      boss: true,
      id: manor.id,
      number: manor.number,
      title: manor.title,
      tagline: manor.tagline,
      requires: rendered,
      hasRound: Boolean(world.rounds[manor.id]),
      gym: manor,
    })
  }
  return spots
}

/* ------------------------------------------------------------------ */
/* Village map engine — ported from the original procedural builder    */
/* ------------------------------------------------------------------ */

type Point = [number, number, number?]
type House = { i: number; j: number; roof: number }
interface Cam {
  x: number
  y: number
  z: number
}

const S = -9
const MAX_GYMS = 30
const VIEW_ZOOM = 1.42 // how far past "fit" the camera leans in, so you stand inside the map
const MAX_ZOOM = 2.8
const CACHE_ZOOM = 2.2 // world cache density, keeps the zoomed view crisp
const PAN_LEAN_X = 0.15 // cursor-driven camera lean, as a share of the frame
const PAN_LEAN_Y = 0.13

const K = (i: number, j: number) => (i + 2000) * 4096 + (j + 2000)
const un = (k: number): [number, number] => [Math.floor(k / 4096) - 2000, (k % 4096) - 2000]

const ROOFS: [string, string][] = [
  ['#e0584a', '#a83a34'],
  ['#4a7fd6', '#30569c'],
  ['#e59a35', '#ab6a1f'],
  ['#8a63b8', '#5f418a'],
  ['#3c9c8f', '#27706a'],
]

interface VillageApi {
  setCleared: (ids: string[]) => void
  enter: (n: number) => void
  cycle: (delta: number) => void
}

interface VillageOptions {
  seed: number
  gymCount: number
  spots: VillageSpotDef[]
  cleared: string[]
  onHover: (n: number | null) => void
  onEntering: (id: string) => void
  onEnterGym: (id: string) => void
}

function createVillage(canvas: HTMLCanvasElement, wrap: HTMLElement, opts: VillageOptions): { destroy: () => void; api: VillageApi } {
  const screen = canvas.getContext('2d')
  if (!screen) return { destroy: () => {}, api: { setCleared: () => {}, enter: () => {}, cycle: () => {} } }
  const cache = document.createElement('canvas')
  const cc = cache.getContext('2d')
  if (!cc) return { destroy: () => {}, api: { setCleared: () => {}, enter: () => {}, cycle: () => {} } }

  const fontFam = getComputedStyle(document.documentElement).getPropertyValue('--font-silkscreen').trim() || 'monospace'

  let SW = 1440
  let SH = 960
  let DPR = 1
  let RES = 1.55

  /* ---------- seeded randomness ---------- */
  let seed = opts.seed | 0
  let rnd: () => number = Math.random
  let R0 = 10
  let phase = 0
  let sx = 0
  let houses: House[] = []
  let houseAt = new Map<number, number>()
  let road = new Map<number, number>()
  let fresh: House[] = []
  let freshAt = 0
  let count = Math.max(1, Math.min(MAX_GYMS, Math.floor(opts.gymCount)))
  let cleared: string[] = [...opts.cleared]
  let dirty = true
  let tiles: [number, number][] = []
  let goal = { x: 0, y: 0, z: 1 }
  let bounds = { l: 0, r: 0, t: 0, b: 0 }
  let viewZ = 1
  let home = { x: 0, y: 0 }
  let cam: Cam | null = null
  let hoverN: number | null = null
  let entering: { id: string; start: number; done: boolean; from: Cam; to: Cam } | null = null
  let last = 0
  let raf = 0
  const ptr = { x: 0, y: 0, inside: false }

  function hash(i: number, j: number, s = 0) {
    let h = Math.imul(i ^ seed, 374761393) ^ Math.imul(j + s * 1013, 668265263)
    h = Math.imul(h ^ (h >>> 13), 1274126177)
    return ((h ^ (h >>> 16)) >>> 0) / 4294967296
  }
  function noise(x: number, y: number, s: number) {
    const i = Math.floor(x)
    const j = Math.floor(y)
    const u = (x - i) ** 2 * (3 - 2 * (x - i))
    const v = (y - j) ** 2 * (3 - 2 * (y - j))
    const a = hash(i, j, s)
    const b = hash(i + 1, j, s)
    const c = hash(i, j + 1, s)
    const d = hash(i + 1, j + 1, s)
    return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v
  }
  const riverX = (j: number) => R0 + Math.round(Math.sin(j * 0.13 + phase) * 2.5 + (noise(j * 0.07, 0, 1) - 0.5) * 6)
  const isRiver = (i: number, j: number) => {
    if (j <= S - 6) return false
    const x = j <= S ? sx : riverX(j)
    return i === x || i === x + 1
  }

  // height of a mountain tile, 0 for flat ground
  function mount(i: number, j: number) {
    const d = i - sx
    const back = S - j
    if (back >= 0 && back < 6 && d >= -4 && d <= 5) {
      // the waterfall's source mountain
      if (d >= -1 && d <= 2) return d === 0 || d === 1 ? 84 : 92
      if (hash(i, j, 8) < 0.8) return 36 + Math.floor(hash(i, j, 9) * 3) * 16
    }
    if (Math.hypot(i, j) < 6 || (j > S && Math.abs(i - riverX(j) - 0.5) < 2.5)) return 0
    const n = noise(i / 7, j / 7, 3)
    return n > 0.74 ? 22 + Math.floor((n - 0.74) * 16) * 20 : 0
  }

  /* ---------- world growth: each new house is added, never moved ---------- */
  const inMansion = (h: { i: number; j: number }, x: number, y: number) =>
    x >= h.i - 1 && x <= h.i + 2 && y >= h.j - 1 && y <= h.j + 1
  function fits(i: number, j: number) {
    for (let x = i - 1; x <= i + 2; x++)
      for (let y = j - 1; y <= j + 2; y++) {
        if (houseAt.has(K(x, y))) return false
        if (y <= j + 1 && (road.has(K(x, y)) || mount(x, y) || isRiver(x, y))) return false // room for the mansion
      }
    return !mount(i + 1, j + 2) && !isRiver(i + 1, j + 2)
  }
  // cheapest winding path from a door to the existing road network
  function connect(start: number, blocked: (x: number, y: number) => boolean) {
    const dist = new Map<number, number>([[start, 0]])
    const prev = new Map<number, number>()
    const queue: number[][] = [[start]]
    for (let d = 0; d < queue.length && d < 220; d++)
      for (const c of queue[d] ?? []) {
        if (dist.get(c) !== d) continue
        if (road.has(c) || !road.size) {
          const path = [c]
          for (let p = c; prev.has(p); ) {
            p = prev.get(p) as number
            path.push(p)
          }
          return path
        }
        for (const n of [c + 4096, c - 4096, c + 1, c - 1]) {
          const [i, j] = un(n)
          if (houseAt.has(n) || mount(i, j) || blocked(i, j)) continue
          const nd = d + (isRiver(i, j) ? 9 : 1 + Math.floor(noise(i / 3, j / 3, 6) * 4))
          if (nd < (dist.get(n) ?? 1e9)) {
            dist.set(n, nd)
            prev.set(n, c)
            ;(queue[nd] ||= []).push(n)
          }
        }
      }
    return undefined
  }
  function grow(n: number) {
    while (houses.length < n) {
      const k = houses.length
      for (let t = 0; ; t++) {
        const from = k ? houses[Math.floor(rnd() * k)] : { i: 0, j: 0 }
        const ang = rnd() * 6.283
        const d = (k ? 4 + rnd() * 7 : rnd() * 3) + t / 25
        const i = Math.round(from.i + Math.cos(ang) * d)
        const j = Math.round(from.j + Math.sin(ang) * d)
        if (!fits(i, j)) continue
        const foot = [K(i, j), K(i + 1, j), K(i, j + 1), K(i + 1, j + 1)]
        foot.forEach((f) => houseAt.set(f, k))
        const path = connect(K(i + 1, j + 2), (x, y) => inMansion({ i, j }, x, y))
        if (!path) {
          foot.forEach((f) => houseAt.delete(f))
          continue
        }
        for (const p of path) if (!road.has(p)) road.set(p, k)
        houses.push({ i, j, roof: Math.floor(rnd() * 5) })
        break
      }
    }
  }

  /* ---------- drawing ---------- */
  const P = (x: number, y: number, z = 0): [number, number] => [(x - y) * 32, (x + y) * 16 - z]
  function poly(c: CanvasRenderingContext2D, col: string, pts: Point[]) {
    c.fillStyle = col
    c.beginPath()
    pts.forEach((p, k) => (k ? c.lineTo(...P(...p)) : c.moveTo(...P(...p))))
    c.fill()
  }
  const quad = (c: CanvasRenderingContext2D, col: string, x0: number, y0: number, x1: number, y1: number, z = 0) =>
    poly(c, col, [
      [x0, y0, z],
      [x1, y0, z],
      [x1, y1, z],
      [x0, y1, z],
    ])
  function box(
    c: CanvasRenderingContext2D,
    x0: number,
    y0: number,
    x1: number,
    y1: number,
    z0: number,
    z1: number,
    top: string,
    left: string,
    right: string,
  ) {
    poly(c, left, [
      [x0, y1, z0],
      [x1, y1, z0],
      [x1, y1, z1],
      [x0, y1, z1],
    ])
    poly(c, right, [
      [x1, y1, z0],
      [x1, y0, z0],
      [x1, y0, z1],
      [x1, y1, z1],
    ])
    quad(c, top, x0, y0, x1, y1, z1)
  }
  function rect(c: CanvasRenderingContext2D, col: string, x: number, y: number, w: number, h: number) {
    c.fillStyle = col
    c.fillRect(x, y, w, h)
  }
  function dot(c: CanvasRenderingContext2D, col: string, x: number, y: number, r: number) {
    c.fillStyle = col
    c.beginPath()
    c.arc(x, y, r, 0, 7)
    c.fill()
  }
  function tri(c: CanvasRenderingContext2D, col: string, x: number, y: number, w: number, h: number) {
    c.fillStyle = col
    c.beginPath()
    c.moveTo(x - w, y)
    c.lineTo(x, y - h)
    c.lineTo(x + w, y)
    c.fill()
  }
  function scenery(c: CanvasRenderingContext2D, i: number, j: number, z: number) {
    const r = hash(i, j, 11)
    const [x, y] = P(i + 0.5 + (hash(i, j, 12) - 0.5) * 0.4, j + 0.5 + (hash(i, j, 13) - 0.5) * 0.4, z)
    if (r < (noise(i / 6, j / 6, 2) > 0.58 ? 0.6 : 0.06)) {
      if (z || noise(i / 11, j / 11, 5) > 0.5) {
        rect(c, '#6b4a2f', x - 2, y - 8, 5, 9)
        ;['#1f5a3a', '#2a7047', '#379057'].forEach((col, k) => tri(c, col, x, y - 5 - k * 9, 15 - k * 3, 18))
      } else {
        rect(c, '#7a5434', x - 3, y - 12, 6, 13)
        dot(c, '#2c7446', x, y - 22, 13)
        dot(c, '#46a05a', x - 3, y - 26, 9)
        dot(c, '#74c46e', x - 5, y - 29, 4)
      }
    } else if (r > 0.97) {
      tri(c, '#8d9097', x - 4, y + 4, 12, 14)
      tri(c, '#b4b7bd', x + 6, y + 5, 9, 10)
    } else if (r > 0.93 && !z)
      for (const [a, b] of [
        [-10, 0],
        [0, -5],
        [9, 2],
        [-1, 6],
      ]) {
        rect(c, '#3f8f45', x + a, y + b, 4, 3)
        rect(c, ['#ff6f7d', '#ffe066', '#fff'][Math.floor(r * 997) % 3], x + a, y + b - 3, 4, 4)
      }
  }
  function house(c: CanvasRenderingContext2D, { i: a, j: b, roof }: House) {
    const [front, back] = ROOFS[roof % ROOFS.length]
    const H = 28
    const R = 52
    const x0 = a + 0.15
    const x1 = a + 1.85
    const y0 = b + 0.2
    const y1 = b + 1.8
    const ym = (y0 + y1) / 2
    quad(c, 'rgba(20,60,30,.25)', x0 + 0.2, y0 + 0.2, x1 + 0.35, y1 + 0.3)
    box(c, x0, y0, x1, y1, 0, H, '#f8ecd2', '#f8ecd2', '#d3bb90')
    poly(c, back, [
      [x0 - 0.15, y0 - 0.15, H - 3],
      [x1 + 0.15, y0 - 0.15, H - 3],
      [x1 + 0.15, ym, R],
      [x0 - 0.15, ym, R],
    ])
    poly(c, '#c4a97f', [
      [x1, y1, H],
      [x1, y0, H],
      [x1, ym, R - 2],
    ])
    poly(c, front, [
      [x0 - 0.15, y1 + 0.15, H - 3],
      [x1 + 0.15, y1 + 0.15, H - 3],
      [x1 + 0.15, ym, R],
      [x0 - 0.15, ym, R],
    ])
    const face = (xa: number, xb: number, za: number, zb: number, col: string) =>
      poly(c, col, [
        [xa, y1, za],
        [xb, y1, za],
        [xb, y1, zb],
        [xa, y1, zb],
      ])
    face(a + 1.33, a + 1.67, 0, 19, '#94582f')
    face(a + 0.35, a + 0.65, 9, 19, '#6fc6ea')
    face(a + 0.85, a + 1.1, 9, 19, '#6fc6ea')
    box(c, a + 0.4, b + 0.55, a + 0.65, b + 0.8, 38, R + 9, '#5d3b34', '#b5654f', '#8f4b3b')
  }
  function mansion(c: CanvasRenderingContext2D, { i, j }: House) {
    const x0 = i - 0.85
    const x1 = i + 2.85
    const y0 = j - 0.85
    const y1 = j + 1.9
    const ym = (y0 + y1) / 2
    const H = 62
    const R = 108
    const face = (xa: number, xb: number, za: number, zb: number, col: string) =>
      poly(c, col, [
        [xa, y1, za],
        [xb, y1, za],
        [xb, y1, zb],
        [xa, y1, zb],
      ])
    quad(c, 'rgba(20,40,30,.3)', x0 + 0.2, y0 + 0.2, x1 + 0.35, y1 + 0.25)
    box(c, x0, y0, x1, y1, 0, H, '#cfc6d8', '#cfc6d8', '#a094b2')
    poly(c, '#4a1d34', [
      [x0, y0, H],
      [x1, y0, H],
      [x1, ym, R],
      [x0, ym, R],
    ])
    poly(c, '#b3a7c2', [
      [x1, y1, H],
      [x1, y0, H],
      [x1, ym, R - 3],
    ])
    poly(c, '#7d2f50', [
      [x0, y1, H],
      [x1, y1, H],
      [x1, ym, R],
      [x0, ym, R],
    ])
    face(x0, x1, H - 4, H, '#ffd23f')
    face(i + 1.1, i + 1.9, 0, 34, '#ffd23f')
    face(i + 1.18, i + 1.82, 0, 30, '#3a1f28')
    for (const x of [0.05, 0.55, 1.35]) {
      face(i + x, i + x + 0.3, 39, 52, '#ffe27a')
      if (x < 1) face(i + x, i + x + 0.3, 12, 26, '#ffe27a')
    }
    for (const x of [x0, x1 - 0.7]) {
      // corner towers with flags
      const a = x + 0.7
      const b = y1 - 0.7
      const apex: Point = [x + 0.35, y1 - 0.35, 132]
      box(c, x, b, a, y1, 0, 90, '#cfc6d8', '#ddd5e6', '#a094b2')
      poly(c, '#7d2f50', [
        [x - 0.1, y1 + 0.1, 90],
        [a + 0.1, y1 + 0.1, 90],
        apex,
      ])
      poly(c, '#4a1d34', [
        [a + 0.1, y1 + 0.1, 90],
        [a + 0.1, b - 0.1, 90],
        apex,
      ])
      poly(c, '#ffe27a', [
        [x + 0.2, y1, 60],
        [x + 0.5, y1, 60],
        [x + 0.5, y1, 76],
        [x + 0.2, y1, 76],
      ])
      const [px, py] = P(...apex)
      rect(c, '#3b4248', px - 1, py - 16, 3, 17)
      rect(c, '#e0584a', px + 2, py - 16, 14, 9)
    }
  }

  /* ---------- camera framing ---------- */
  // Lean in on the houses themselves, not the whole world bounding box.
  function frameCamera() {
    let hx = 0
    let hy = 0
    let w = 0
    for (let k = 0; k < Math.min(count, houses.length); k++) {
      const [x, y] = P(houses[k].i + 1, houses[k].j + 1)
      hx += x
      hy += y
      w++
    }
    const boss = houses[count]
    if (boss) {
      const [x, y] = P(boss.i + 1, boss.j + 1)
      hx += x
      hy += y
      w++
    }
    home = w ? { x: hx / w, y: hy / w } : { x: goal.x, y: goal.y }
    // portrait phones get an extra push-in so the village still feels close
    const portraitBoost = SH > SW * 1.15 ? 1.35 : 1
    viewZ = Math.min(goal.z * VIEW_ZOOM * portraitBoost, MAX_ZOOM)
  }

  /* ---------- painting the world into the offscreen cache ---------- */
  function rebuild() {
    grow(count + 1)
    const seen = new Set<number>()
    const list = houses.slice(0, count)
    const boss = houses[count]
    const stamp = (ci: number, cj: number, r: number) => {
      for (let i = ci - r - 2; i <= ci + r + 2; i++)
        for (let j = cj - r - 2; j <= cj + r + 2; j++)
          if (Math.hypot(i - ci, j - cj) <= r + (noise(i / 3, j / 3, 4) - 0.5) * 5) seen.add(K(i, j))
    }
    stamp(sx, S - 2, 7)
    stamp(0, 0, 8)
    let far = 8
    for (const h of list) {
      stamp(h.i, h.j, 6)
      far = Math.max(far, h.j + 5)
    }
    if (boss) {
      stamp(boss.i, boss.j, 9)
      far = Math.max(far, boss.j + 8)
    }
    for (let j = S; j <= far; j += 2) stamp(riverX(j), j, 3)
    for (const [k, owner] of road) if (owner <= count) seen.add(k)
    tiles = [...seen].map(un).sort((a, b) => a[0] + a[1] - (b[0] + b[1]) || a[0] - b[0])

    let l = 1e9
    let r = -1e9
    let t = 1e9
    let b = -1e9
    for (const [i, j] of tiles) {
      l = Math.min(l, (i - j - 1) * 32)
      r = Math.max(r, (i - j + 1) * 32)
      t = Math.min(t, (i + j) * 16 - 90)
      b = Math.max(b, (i + j + 2) * 16 + 14)
    }
    bounds = { l, r, t, b }
    goal = { x: (l + r) / 2, y: (t + b) / 2, z: Math.min(SW / (r - l + 60), SH / (b - t + 60), 1.6) }
    frameCamera()

    // paint the whole world once, at a density that stays crisp when zoomed in
    const c = cc
    const c2 = c as CanvasRenderingContext2D
    const isRoad = (i: number, j: number) => (road.get(K(i, j)) ?? Infinity) <= count
    const dp = goal.z * RES
    c2.setTransform(1, 0, 0, 1, 0, 0)
    c2.clearRect(0, 0, cache.width, cache.height)
    c2.setTransform(dp, 0, 0, dp, cache.width / 2 - goal.x * dp, cache.height / 2 - goal.y * dp)
    for (const [i, j] of tiles) {
      // flat ground
      if (mount(i, j)) continue
      if (!seen.has(K(i, j + 1)))
        poly(c2, '#8a6b45', [
          [i, j + 1, -14],
          [i + 1, j + 1, -14],
          [i + 1, j + 1, 0],
          [i, j + 1, 0],
        ])
      if (!seen.has(K(i + 1, j)))
        poly(c2, '#735637', [
          [i + 1, j + 1, -14],
          [i + 1, j, -14],
          [i + 1, j, 0],
          [i + 1, j + 1, 0],
        ])
      const col = isRiver(i, j) ? '#49aee0' : isRoad(i, j) ? '#e6d096' : hash(i, j) < 0.25 ? '#7ac55c' : '#83cb62'
      quad(c2, col, i, j, i + 1.04, j + 1.04)
    }
    for (const [i, j] of tiles) {
      // everything that stands up
      const h = mount(i, j)
      const id = houseAt.get(K(i, j))
      if (h) {
        const water = isRiver(i, j)
        const top = water ? '#49aee0' : h >= 80 && !water && hash(i, j, 9) > 0.5 ? '#eef3f7' : h >= 60 ? '#a99d8b' : '#6fae55'
        box(c2, i, j, i + 1.03, j + 1.03, -14, h, top, water && j === S ? '#a9e0fa' : '#806e5c', water ? '#49aee0' : '#685848')
        if (!water && h < 60) scenery(c2, i, j, h)
      } else if (boss && inMansion(boss, i, j)) {
        if (i === boss.i + 2 && j === boss.j + 1) mansion(c2, boss)
      } else if ((id ?? 1e9) < count) {
        const o = houses[id as number]
        if (i === o.i + 1 && j === o.j + 1) house(c2, o)
      } else if (isRoad(i, j)) {
        if (isRiver(i, j)) box(c2, i, j, i + 1, j + 1, 2, 7, '#b98553', '#8d5f38', '#764e2d')
        else if (hash(i, j, 14) > 0.93) {
          const [x, y] = P(i + 0.88, j + 0.88)
          rect(c2, '#3b4248', x - 1, y - 28, 3, 28)
          dot(c2, '#ffe27a', x, y - 30, 5)
        }
      } else if (!isRiver(i, j)) scenery(c2, i, j, 0)
    }
  }

  function resize() {
    const r = wrap.getBoundingClientRect()
    SW = Math.max(320, Math.round(r.width))
    SH = Math.max(320, Math.round(r.height))
    DPR = Math.min(window.devicePixelRatio || 1, 2)
    RES = Math.max(1, Math.min(CACHE_ZOOM * Math.min(DPR, 2), 3200 / SW))
    canvas.width = Math.round(SW * DPR)
    canvas.height = Math.round(SH * DPR)
    cache.width = Math.round(SW * RES)
    cache.height = Math.round(SH * RES)
    dirty = true
  }

  /* ---------- progress, hover and camera helpers ---------- */
  function isOpen(def: VillageSpotDef | undefined) {
    if (!def || !def.hasRound) return false
    return def.requires.every((r) => cleared.includes(r))
  }
  function isCleared(def: VillageSpotDef | undefined) {
    return Boolean(def && cleared.includes(def.id))
  }
  function anchorOf(n: number): [number, number] | null {
    const h = houses[n]
    if (!h) return null
    return n === count ? P(h.i + 1, h.j + 0.5, 150) : P(h.i + 1, h.j + 1, 56)
  }
  function pickAt(): number | null {
    if (!cam) return null
    let best: number | null = null
    let dist = Infinity
    for (let n = 0; n <= count; n++) {
      const a = anchorOf(n)
      if (!a) continue
      const x = SW / 2 + (a[0] - cam.x) * cam.z
      const y = SH / 2 + (a[1] - cam.y) * cam.z
      const d = Math.hypot(ptr.x - x, ptr.y - y)
      if (d < dist) {
        dist = d
        best = n
      }
    }
    return best !== null && dist < Math.max(34, 44 * cam.z) ? best : null
  }
  function setHover(n: number | null) {
    if (n === hoverN) return
    hoverN = n
    opts.onHover(n)
    canvas.style.cursor = n !== null ? 'pointer' : 'default'
  }
  function startEnter(n: number) {
    if (entering || !cam) return
    const def = opts.spots[n]
    if (!def || !isOpen(def)) return
    const h = houses[n]
    if (!h) return
    const a = n === count ? P(h.i + 1, h.j + 0.5, 58) : P(h.i + 1, h.j + 1, 24)
    entering = {
      id: def.id,
      start: performance.now(),
      done: false,
      from: { ...cam },
      to: { x: a[0], y: a[1], z: Math.min(cam.z * 2.2, MAX_ZOOM * 2) },
    }
    setHover(null)
    opts.onEntering(def.id)
  }

  /* ---------- animation loop ---------- */
  function loop(now: number) {
    raf = requestAnimationFrame(loop)
    if (dirty) {
      rebuild()
      dirty = false
      if (!cam) cam = { x: home.x, y: home.y, z: viewZ }
    }
    if (!cam) return

    const dt = Math.min(now - last, 50)
    last = now

    if (!entering && ptr.inside) setHover(pickAt())

    // cursor near an edge leans the camera that way: "standing inside" the map
    const panX = (SW / viewZ) * PAN_LEAN_X
    const panY = (SH / viewZ) * PAN_LEAN_Y
    const rx = ptr.inside ? Math.max(-1, Math.min(1, (ptr.x / SW - 0.5) * 2)) : 0
    const ry = ptr.inside ? Math.max(-1, Math.min(1, (ptr.y / SH - 0.5) * 2)) : 0
    const k = 1 - Math.exp(-dt / 190)
    let fade = 0

    if (entering) {
      const e = Math.min(1, (now - entering.start) / 720)
      const e2 = 1 - Math.pow(1 - e, 3)
      cam.x = entering.from.x + (entering.to.x - entering.from.x) * e2
      cam.y = entering.from.y + (entering.to.y - entering.from.y) * e2
      cam.z = entering.from.z * Math.pow(entering.to.z / entering.from.z, e2)
      fade = Math.max(0, (e - 0.68) / 0.32)
      if (e >= 1 && !entering.done) {
        entering.done = true
        opts.onEnterGym(entering.id)
      }
    } else {
      cam.x += (home.x + rx * panX - cam.x) * k
      cam.y += (home.y + ry * panY - cam.y) * k
      cam.z += (viewZ - cam.z) * k
    }

    const c = screen as CanvasRenderingContext2D

    //--- cloud sea, then the cached world on top ---
    c.setTransform(DPR, 0, 0, DPR, 0, 0)
    c.imageSmoothingEnabled = true
    drawCloudSea(c, now)
    const q = cam.z / (goal.z * RES)
    c.imageSmoothingEnabled = q < 0.98
    c.setTransform(
      q * DPR,
      0,
      0,
      q * DPR,
      DPR * (SW / 2 + (goal.x - cam.x) * cam.z) - q * DPR * cache.width / 2,
      DPR * (SH / 2 + (goal.y - cam.y) * cam.z) - q * DPR * cache.height / 2,
    )
    c.drawImage(cache, 0, 0)

    //--- living bits in world space ---
    c.setTransform(cam.z * DPR, 0, 0, cam.z * DPR, (SW / 2 - cam.x * cam.z) * DPR, (SH / 2 - cam.y * cam.z) * DPR)
    const line = (a: Point, b: Point) => {
      c.beginPath()
      c.moveTo(...P(...a))
      c.lineTo(...P(...b))
      c.stroke()
    }
    c.lineWidth = 3
    c.strokeStyle = '#fff'
    for (let n = 0; n < 12; n++) {
      const x = sx + 0.1 + ((n * 0.67) % 1.8)
      const z = 84 - ((now / 7 + n * 41) % 76)
      line([x, S + 1, z], [x, S + 1, z - 8])
    }
    for (let n = 0; n < 10; n++) dot(c, 'rgba(255,255,255,.85)', ...P(sx + 0.1 + n * 0.2, S + 1.15), 5 + 3 * Math.sin(now / 160 + n * 2))
    c.strokeStyle = '#bfe9fb'
    for (const [i, j] of tiles)
      if (j > S && i === riverX(j) && j % 3 === 0) {
        // current
        const y = j + (now / 900 + hash(i, j)) % 1
        const x = riverX(Math.floor(y)) + 0.4 + hash(i, j, 2) * 1.2
        line([x, y], [x, y + 0.4])
      }
    const age = (now - freshAt) / 1200 // ring around new houses
    if (age < 1) {
      c.strokeStyle = `rgba(255,255,255,${1 - Math.max(0, age)})`
      for (const h of fresh) {
        const [x, y] = P(h.i + 1, h.j + 1)
        c.beginPath()
        c.ellipse(x, y, 40 + age * 60, 20 + age * 30, 0, 0, 7)
        c.stroke()
      }
    }

    //--- gym labels drawn live so they stay crisp and react to hover ---
    const fs = 15 / cam.z
    c.textAlign = 'center'
    c.textBaseline = 'middle'
    for (let n = 0; n <= count; n++) {
      const h = houses[n]
      const def = opts.spots[n]
      if (!h || !def) continue
      const boss = n === count
      const [x, y] = boss ? P(h.i + 1, h.j + 0.5, 155) : P(h.i + 1, h.j + 1, 66)
      const open = isOpen(def)
      const clearedNow = isCleared(def)
      const hovered = hoverN === n && !entering
      const label = boss ? 'FINAL' : String(n + 1)
      const labelSize = boss ? Math.max(fs * 0.8, 11 / cam.z) : fs
      c.font = `700 ${labelSize}px ${fontFam}, monospace`
      const w = c.measureText(label).width + labelSize * (boss ? 1.1 : 0.75)
      const hh = labelSize * (boss ? 1.35 : 1.2)
      const bx = x - w / 2
      const by = boss ? y - labelSize * 1.45 : y - labelSize * 1.2
      rect(c, boss ? (open ? '#ffd23f' : '#d9b23e') : clearedNow ? '#287b53' : open ? '#1f3a2c' : '#53635d', bx, by, w, hh)
      c.fillStyle = boss ? '#3a1020' : '#fff'
      c.fillText(label, x, by + hh / 2 + labelSize * 0.06)
      if (!boss && !open) {
        const lx = bx + w + labelSize * 0.42
        const ly = by + labelSize * 0.28
        rect(c, '#f0c75d', lx - labelSize * 0.5, ly - labelSize * 0.5, labelSize, labelSize)
        c.fillStyle = '#263b31'
        c.font = `700 ${Math.max(9 / cam.z, labelSize * 0.62)}px ${fontFam}, monospace`
        c.fillText('L', lx, ly + labelSize * 0.04)
      }
      if (hovered) {
        c.strokeStyle = '#fff'
        c.lineWidth = Math.max(2 / cam.z, labelSize * 0.16)
        const pad = labelSize * 0.22
        c.strokeRect(bx - pad, by - pad, w + pad * 2, hh + pad * 2)
        const bob = Math.sin(now / 140) * labelSize * 0.26
        const ay = by - labelSize * 0.75 + bob
        c.fillStyle = '#ffd23f'
        c.beginPath()
        c.moveTo(x - labelSize * 0.45, ay - labelSize * 0.7)
        c.lineTo(x + labelSize * 0.45, ay - labelSize * 0.7)
        c.lineTo(x, ay)
        c.closePath()
        c.fill()
      }
    }

    //--- clouds hugging every edge so the world seems endless ---
    c.setTransform(DPR, 0, 0, DPR, 0, 0)
    drawClouds(c, now)

    if (fade > 0) {
      c.fillStyle = `rgba(244,251,255,${fade})`
      c.fillRect(0, 0, SW, SH)
    }
  }

  // A drifting sea of clouds under the village: wherever the generated land
  // ends, it meets clouds instead of an edge.
  function drawCloudSea(c: CanvasRenderingContext2D, now: number) {
    const g = c.createLinearGradient(0, 0, 0, SH)
    g.addColorStop(0, '#bcdff2')
    g.addColorStop(1, '#e6f4fb')
    c.fillStyle = g
    c.fillRect(0, 0, SW, SH)
    const z = cam?.z ?? 1
    const ox = (home.x - (cam?.x ?? home.x)) * z * 0.35
    const oy = (home.y - (cam?.y ?? home.y)) * z * 0.35
    const step = 150
    const drift = now * 0.006
    const cols = Math.ceil(SW / step) + 4
    const rows = Math.ceil(SH / step) + 4
    const span = cols * step
    for (let gy = -2; gy < rows; gy++) {
      for (let gx = -2; gx < cols; gx++) {
        const h1 = Math.sin(gx * 12.9898 + gy * 78.233) * 43758.5453
        const h2 = Math.sin(gx * 39.346 + gy * 11.135) * 24634.6345
        const r1 = h1 - Math.floor(h1)
        const r2 = h2 - Math.floor(h2)
        const x = ((((gx * step + r1 * step + drift + ox) % span) + span) % span) - 2 * step
        const y = gy * step + r2 * 70 + oy
        const r = 52 + r2 * 40
        c.fillStyle = 'rgba(255,255,255,0.72)'
        c.beginPath()
        c.ellipse(x, y, r * 1.5, r * 0.72, 0, 0, 7)
        c.fill()
        c.fillStyle = 'rgba(255,255,255,0.9)'
        c.beginPath()
        c.ellipse(x - r * 0.35, y - r * 0.2, r * 0.7, r * 0.42, 0, 0, 7)
        c.fill()
      }
    }
  }

  function drawClouds(c: CanvasRenderingContext2D, now: number) {
    const thick = Math.max(46, Math.min(Math.min(SW, SH) * 0.1, 96))
    const bank = (map: [number, number, number, number, number, number], len: number, drift: number, ph: number) => {
      c.save()
      c.transform(...map)
      // solid core so nothing behind the clouds can ever peek through
      rect(c, '#f6fcff', -thick, 0, len + thick * 2, thick * 0.56)
      const puff = (a: number, shadow: boolean) => {
        const r = 33 + 12 * Math.sin(a * 0.018 + drift + ph) + 7 * Math.sin(a * 0.043 - drift * 1.6 + ph * 2)
        const wobble = 13 * Math.sin(a * 0.03 + drift * 0.8 + ph) + 7 * Math.sin(a * 0.067 - drift * 1.25 + ph)
        const d = thick - r + wobble + (shadow ? 11 : 0)
        c.fillStyle = shadow ? '#c6e3f4' : '#f6fcff'
        c.beginPath()
        c.arc(a, d, r, 0, 7)
        c.fill()
      }
      const from = -thick
      const to = len + thick
      for (let a = Math.floor(from / 22) * 22; a <= to; a += 22) puff(a, true)
      for (let a = Math.floor(from / 22) * 22; a <= to; a += 22) puff(a, false)
      c.restore()
    }
    const drift = now * 0.004
    bank([1, 0, 0, 1, 0, 0], SW, drift, 0) // top
    bank([1, 0, 0, -1, 0, SH], SW, -drift, 2.1) // bottom
    bank([0, 1, 1, 0, 0, 0], SH, drift * 0.8, 4.2) // left
    bank([0, 1, -1, 0, SW, 0], SH, -drift * 0.8, 6.0) // right
  }

  function newMap(s: number) {
    seed = s
    let a = s
    rnd = () => {
      a = (a + 0x6d2b79f5) | 0
      let t2 = Math.imul(a ^ (a >>> 15), 1 | a)
      t2 ^= t2 + Math.imul(t2 ^ (t2 >>> 7), 61 | t2)
      return ((t2 ^ (t2 >>> 14)) >>> 0) / 4294967296
    }
    R0 = (rnd() < 0.5 ? -1 : 1) * (7 + Math.floor(rnd() * 4))
    phase = rnd() * 6.283
    sx = riverX(S)
    houses = []
    houseAt = new Map()
    road = new Map()
    fresh = []
    const n = count
    count = 0
    cam = null
    setHouseCount(n)
  }
  function setHouseCount(n: number) {
    n = Math.max(1, Math.min(MAX_GYMS, Math.floor(Number(n) || 1)))
    if (n > count) {
      grow(n + 1)
      fresh = houses.slice(count, n).slice(-20)
      freshAt = performance.now()
    } else fresh = []
    count = n
    dirty = true
  }

  /* ---------- pointer + resize ---------- */
  function onMove(e: PointerEvent) {
    const r = canvas.getBoundingClientRect()
    ptr.x = e.clientX - r.left
    ptr.y = e.clientY - r.top
    ptr.inside = true
  }
  function onLeave() {
    ptr.inside = false
    if (!entering) setHover(null)
  }
  function onClick(e: MouseEvent) {
    if (entering) return
    const r = canvas.getBoundingClientRect()
    ptr.x = e.clientX - r.left
    ptr.y = e.clientY - r.top
    ptr.inside = true
    const n = pickAt()
    if (n === null) return
    if (hoverN !== n) {
      setHover(n)
      return
    }
    startEnter(n)
  }

  resize()
  newMap(seed)
  canvas.addEventListener('pointermove', onMove)
  canvas.addEventListener('pointerleave', onLeave)
  canvas.addEventListener('click', onClick)
  const ro = new ResizeObserver(() => resize())
  ro.observe(wrap)
  document.fonts?.ready.then(() => {
    dirty = true
  })
  raf = requestAnimationFrame(loop)

  return {
    destroy() {
      cancelAnimationFrame(raf)
      ro.disconnect()
      canvas.removeEventListener('pointermove', onMove)
      canvas.removeEventListener('pointerleave', onLeave)
      canvas.removeEventListener('click', onClick)
    },
    api: {
      setCleared(ids: string[]) {
        cleared = [...ids]
      },
      enter(n: number) {
        startEnter(n)
      },
      cycle(delta: number) {
        const total = count + 1
        const cur = hoverN ?? (delta > 0 ? -1 : total)
        setHover((cur + delta + total) % total)
      },
    },
  }
}

/* ------------------------------------------------------------------ */
/* Screen                                                              */
/* ------------------------------------------------------------------ */

interface GymMapProps {
  world: GymWorld
  clearedGyms: string[]
  onEnterGym: (id: string) => void
  onExit: () => void
}

export function GymMap({ world, clearedGyms, onEnterGym, onExit }: GymMapProps) {
  const { seed, gymHouseCount } = world
  const [hoverN, setHoverN] = useState<number | null>(null)
  const [enteringId, setEnteringId] = useState<string | null>(null)
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const wrapRef = useRef<HTMLDivElement>(null)
  const apiRef = useRef<VillageApi | null>(null)

  const gymCount = Math.max(1, Math.min(30, Math.floor(gymHouseCount)))
  const spots = useMemo(() => buildSpots(gymCount, world), [gymCount, world])

  const onEnterGymRef = useRef(onEnterGym)
  onEnterGymRef.current = onEnterGym
  const clearedRef = useRef(clearedGyms)
  clearedRef.current = clearedGyms

  useEffect(() => {
    const canvas = canvasRef.current
    const wrap = wrapRef.current
    if (!canvas || !wrap) return
    const village = createVillage(canvas, wrap, {
      seed,
      gymCount,
      spots,
      cleared: clearedRef.current,
      onHover: setHoverN,
      onEntering: setEnteringId,
      onEnterGym: (id) => onEnterGymRef.current(id),
    })
    apiRef.current = village.api
    return () => {
      village.destroy()
      apiRef.current = null
    }
  }, [seed, gymCount, spots])

  useEffect(() => {
    apiRef.current?.setCleared(clearedGyms)
  }, [clearedGyms])

  const hovered = hoverN !== null ? spots[hoverN] : undefined
  const hoveredCleared = Boolean(hovered && clearedGyms.includes(hovered.id))
  const hoveredLocked = Boolean(hovered && (!hovered.hasRound || !hovered.requires.every((r) => clearedGyms.includes(r))))
  const hoveredRound = hovered ? world.rounds[hovered.id] : undefined
  const lockedNames = hovered
    ? hovered.requires.filter((r) => !clearedGyms.includes(r)).map((id) => world.gyms.find((g) => g.id === id)?.title ?? id)
    : []

  function handleKeyDown(e: React.KeyboardEvent<HTMLCanvasElement>) {
    if (e.key === 'ArrowRight' || e.key === 'ArrowDown') {
      e.preventDefault()
      apiRef.current?.cycle(1)
    } else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') {
      e.preventDefault()
      apiRef.current?.cycle(-1)
    } else if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault()
      if (hoverN !== null) apiRef.current?.enter(hoverN)
    } else if (e.key === 'Escape') {
      onExit()
    }
  }

  return (
    <div className="flex h-dvh flex-col overflow-hidden bg-background">
      <header className="relative z-20 flex h-14 shrink-0 items-center justify-between gap-3 border-b-2 border-border bg-surface px-3 md:px-5">
        <div className="flex min-w-0 items-center gap-3">
          <PixelButton variant="dark" size="sm" onClick={onExit} aria-label={`Back to ${world.backLabel}`}>
            <ArrowLeft className="size-3.5" aria-hidden="true" />
            <span className="hidden sm:inline">{world.backLabel}</span>
          </PixelButton>
          <span className="flex items-center gap-2 font-display text-[11px] tracking-[0.1em] text-foreground uppercase">
            <LogoMark className="size-3.5 text-primary" />
            {world.name}
          </span>
          <Tag className="hidden md:inline-flex">{world.tag}</Tag>
        </div>
        <div className="flex items-center gap-2">
          <span className="hidden font-display text-[9px] tracking-[0.14em] text-muted uppercase sm:inline">
            {spots.length} locations
          </span>
          <Tag tone={clearedGyms.length ? 'accent' : 'muted'}>
            Cleared {clearedGyms.length}/{spots.length}
          </Tag>
        </div>
      </header>

      <section className="relative min-h-0 flex-1" aria-label={`${world.name} map`}>
        <div ref={wrapRef} className="absolute inset-0 overflow-hidden bg-[#a9dcf2]">
          <canvas
            ref={canvasRef}
            className="block h-full w-full touch-none select-none"
            role="img"
            tabIndex={0}
            aria-label={`A procedural pixel map of ${world.name}. Wander with the cursor, hover a house to peek inside, and click an unlocked house to open its activity.`}
            aria-describedby="map-hint"
            onKeyDown={handleKeyDown}
          />
        </div>

        {/* peek card: anchored bottom-center like a village dialogue box */}
        {hovered && !enteringId && (
          <div className="pointer-events-none absolute inset-x-0 bottom-4 z-20 flex justify-center px-3">
            <div className="animate-pop w-[min(22rem,92vw)] border-2 border-primary bg-surface/95 p-3.5 pixel-shadow backdrop-blur-sm">
              <div className="flex items-center justify-between gap-2">
                <Tag tone="primary">{hovered.boss ? 'Championship' : `Gym ${hovered.number}`}</Tag>
                {hoveredCleared ? (
                  <Tag tone="accent">Cleared</Tag>
                ) : hoveredLocked ? (
                  <span className="flex items-center gap-1 font-display text-[9px] tracking-[0.12em] text-muted uppercase">
                    <Lock className="size-3" aria-hidden="true" />
                    Locked
                  </span>
                ) : (
                  <span className="font-display text-[9px] tracking-[0.12em] text-accent uppercase">Open</span>
                )}
              </div>
              <h2 className="mt-2.5 font-display text-[12px] leading-relaxed text-foreground uppercase">{hovered.title}</h2>
              <p className="mt-1.5 text-[13px] leading-relaxed text-muted">{hovered.tagline}</p>
              <div className="mt-2.5 border-t-2 border-dashed border-border pt-2.5 text-xs leading-relaxed">
                {hoveredLocked ? (
                  <p className="flex items-start gap-1.5 text-muted">
                    <Lock className="mt-0.5 size-3 shrink-0" aria-hidden="true" />
                    <span>
                      {!hovered.hasRound
                        ? 'Sage is still writing this one. Try another house.'
                        : lockedNames.length === 1
                          ? `Clear ${lockedNames[0]} first.`
                          : `Clear ${lockedNames[0]} + ${lockedNames.length - 1} more first.`}
                    </span>
                  </p>
                ) : hoveredRound ? (
                  <>
                    <p className="text-foreground">{hoveredRound.goal}</p>
                    <p className="mt-1.5 font-display text-[9px] tracking-[0.14em] text-primary uppercase">
                      {hoveredRound.modules
                        ? `Situation round · from ${hoveredRound.modules.length} modules · click to walk in`
                        : 'Click the house to start the activity'}
                    </p>
                  </>
                ) : (
                  <p className="text-muted">Click the house to walk in.</p>
                )}
              </div>
            </div>
          </div>
        )}

        <p
          id="map-hint"
          className="pointer-events-none absolute bottom-4 left-4 z-10 hidden max-w-[15rem] border-2 border-border bg-surface/95 px-3 py-2 font-display text-[9px] leading-relaxed tracking-[0.12em] text-muted uppercase sm:block"
        >
          {world.hint}
        </p>
        <p className="pointer-events-none absolute top-3 left-1/2 z-10 -translate-x-1/2 border-2 border-border bg-surface/90 px-3 py-2 font-display text-[9px] tracking-[0.12em] text-muted uppercase sm:hidden">
          Touch a side to look around · Tap a house
        </p>
      </section>
    </div>
  )
}
