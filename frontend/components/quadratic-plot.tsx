'use client'

import { useEffect, useRef, useState } from 'react'

export type Expression = (x: number) => number

const VIEW_W = 640
const VIEW_H = 400
const UNIT = 26
const OX = VIEW_W / 2
const OY = VIEW_H / 2
const X_MIN = -12
const X_MAX = 12
const Y_MIN = -7
const Y_MAX = 7
const MONO = '"IBM Plex Mono", ui-monospace, monospace'

const sx = (x: number) => OX + x * UNIT
const sy = (y: number) => OY - y * UNIT
const round2 = (value: number) => Math.round(value * 100) / 100

export function formatNumber(value: number): string {
  const rounded = round2(value)
  return Object.is(rounded, -0) ? '0' : String(rounded)
}

const FUNCTIONS: Record<string, (value: number) => number> = {
  sqrt: Math.sqrt,
  sin: Math.sin,
  cos: Math.cos,
  abs: Math.abs,
}

export function compileExpression(source: string): Expression | null {
  const compact = source.replace(/\s+/g, '').replace(/−/g, '-')
  const pattern = /\d*\.?\d+|sqrt|sin|cos|abs|[()+\-*/^x]/g
  const list: string[] = []
  let cursor = 0
  let match: RegExpExecArray | null = pattern.exec(compact)
  while (match !== null) {
    if (match.index !== cursor) return null
    list.push(match[0])
    cursor = pattern.lastIndex
    match = pattern.exec(compact)
  }
  if (list.length === 0 || cursor !== compact.length) return null
  let index = 0
  const peek = () => list[index]

  function atom(): Expression {
    const token = list[index++]
    if (token === undefined) throw new Error('incomplete expression')
    if (token === 'x') return (x) => x
    if (token === '(') {
      const inner = sum()
      if (list[index++] !== ')') throw new Error('unclosed bracket')
      return inner
    }
    const fn = FUNCTIONS[token]
    if (fn) {
      const arg = atom()
      return (x) => fn(arg(x))
    }
    const value = Number(token)
    if (!Number.isFinite(value)) throw new Error('unexpected token')
    return () => value
  }

  function power(): Expression {
    if (peek() === '-') {
      index++
      const operand = power()
      return (x) => -operand(x)
    }
    const base = atom()
    if (peek() === '^') {
      index++
      const exponent = power()
      return (x) => base(x) ** exponent(x)
    }
    return base
  }

  function product(): Expression {
    let left = power()
    while (index < list.length && !['+', '-', ')'].includes(list[index])) {
      const divide = list[index] === '/'
      if (divide || list[index] === '*') index++
      const right = power()
      const prev = left
      left = divide ? (x) => prev(x) / right(x) : (x) => prev(x) * right(x)
    }
    return left
  }

  function sum(): Expression {
    let left = product()
    while (peek() === '+' || peek() === '-') {
      const plus = list[index++] === '+'
      const right = product()
      const prev = left
      left = plus ? (x) => prev(x) + right(x) : (x) => prev(x) - right(x)
    }
    return left
  }

  try {
    const expression = sum()
    return index === list.length ? expression : null
  } catch {
    return null
  }
}

export function formatQuadratic(a: number, b: number, c: number): string {
  const pieces: { sign: string; body: string }[] = []
  if (a !== 0) {
    pieces.push({
      sign: a < 0 ? '−' : '',
      body: `${Math.abs(a) === 1 ? '' : formatNumber(Math.abs(a))}x²`,
    })
  }
  if (b !== 0) {
    pieces.push({
      sign: b < 0 ? '−' : '+',
      body: `${Math.abs(b) === 1 ? '' : formatNumber(Math.abs(b))}x`,
    })
  }
  if (c !== 0 || pieces.length === 0) {
    pieces.push({ sign: c < 0 ? '−' : '+', body: formatNumber(Math.abs(c)) })
  }
  const body = pieces
    .map((piece, i) => (i === 0 ? `${piece.sign === '−' ? '−' : ''}${piece.body}` : ` ${piece.sign} ${piece.body}`))
    .join('')
  return `y = ${body}`
}

interface QuadraticPlotProps {
  a: number
  b: number
  c: number
  extra: Expression | null
  guess: [number, number] | null
  picking: boolean
  onPick: (x: number, y: number) => void
}

export function QuadraticPlot({ a, b, c, extra, guess, picking, onPick }: QuadraticPlotProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const [pointer, setPointer] = useState<[number, number] | null>(null)

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const ctx = canvas.getContext('2d')
    if (!ctx) return

    const dpr = Math.min(2, window.devicePixelRatio || 1)
    canvas.width = VIEW_W * dpr
    canvas.height = VIEW_H * dpr
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0)

    const styles = getComputedStyle(canvas)
    const color = (name: string) => styles.getPropertyValue(name).trim()

    ctx.clearRect(0, 0, VIEW_W, VIEW_H)
    ctx.textBaseline = 'middle'

    for (let n = X_MIN; n <= X_MAX; n++) {
      const axis = n === 0
      ctx.strokeStyle = color(axis ? '--border-strong' : '--border')
      ctx.globalAlpha = axis ? 1 : n % 2 === 0 ? 0.9 : 0.45
      ctx.lineWidth = axis ? 2 : 1
      ctx.beginPath()
      ctx.moveTo(sx(n), 0)
      ctx.lineTo(sx(n), VIEW_H)
      ctx.stroke()
      if (!axis && n % 2 === 0) {
        ctx.globalAlpha = 1
        ctx.fillStyle = color('--muted')
        ctx.font = `12px ${MONO}`
        ctx.textAlign = 'center'
        ctx.fillText(String(n), sx(n), OY + 12)
      }
    }
    for (let n = Y_MIN; n <= Y_MAX; n++) {
      const axis = n === 0
      ctx.strokeStyle = color(axis ? '--border-strong' : '--border')
      ctx.globalAlpha = axis ? 1 : n % 2 === 0 ? 0.9 : 0.45
      ctx.lineWidth = axis ? 2 : 1
      ctx.beginPath()
      ctx.moveTo(0, sy(n))
      ctx.lineTo(VIEW_W, sy(n))
      ctx.stroke()
      if (!axis && n % 2 === 0) {
        ctx.globalAlpha = 1
        ctx.fillStyle = color('--muted')
        ctx.font = `12px ${MONO}`
        ctx.textAlign = 'right'
        ctx.fillText(String(n), OX - 6, sy(n))
      }
    }
    ctx.globalAlpha = 1

    const mark = (x: number, y: number, fill: string, text: string, align: 'left' | 'right' = 'left', below = false) => {
      if (x < X_MIN || x > X_MAX || y < Y_MIN || y > Y_MAX) return
      const px = sx(x)
      const py = sy(y)
      ctx.fillStyle = color('--screen')
      ctx.fillRect(px - 6, py - 6, 12, 12)
      ctx.fillStyle = fill
      ctx.fillRect(px - 4, py - 4, 8, 8)
      if (!text) return
      const side = align === 'left' && px > VIEW_W - 90 ? 'right' : align === 'right' && px < 90 ? 'left' : align
      ctx.font = `14px ${MONO}`
      ctx.textAlign = side
      ctx.fillStyle = fill
      ctx.fillText(text, px + (side === 'left' ? 10 : -10), regionY(py, below))
    }

    const regionY = (py: number, below: boolean) => (below ? Math.min(VIEW_H - 10, py + 16) : Math.max(10, py - 12))

    if (guess) {
      const px = sx(guess[0])
      const py = sy(guess[1])
      ctx.strokeStyle = color('--destructive')
      ctx.lineWidth = 2
      ctx.beginPath()
      ctx.moveTo(px - 7, py - 7)
      ctx.lineTo(px + 7, py + 7)
      ctx.moveTo(px + 7, py - 7)
      ctx.lineTo(px - 7, py + 7)
      ctx.stroke()
      const flip = px > VIEW_W - 110
      ctx.font = `14px ${MONO}`
      ctx.textAlign = flip ? 'right' : 'left'
      ctx.fillStyle = color('--destructive')
      ctx.fillText('your guess', px + (flip ? -10 : 10), Math.max(10, py - 13))
    }

    if (picking) return

    const curve = (fn: Expression, stroke: string, width: number) => {
      ctx.strokeStyle = stroke
      ctx.lineWidth = width
      ctx.beginPath()
      let penDown = false
      for (let px = 0; px <= VIEW_W; px += 2) {
        const py = sy(fn((px - OX) / UNIT))
        if (!Number.isFinite(py) || py < -800 || py > VIEW_H + 800) {
          penDown = false
          continue
        }
        if (!penDown) {
          ctx.moveTo(px, py)
          penDown = true
        } else {
          ctx.lineTo(px, py)
        }
      }
      ctx.stroke()
    }

    if (extra) curve(extra, color('--accent'), 2.5)
    curve((x) => a * x * x + b * x + c, color('--primary'), 3.5)

    mark(0, c, color('--accent'), 'y-intercept', 'left', true)
    if (a !== 0) {
      const discriminant = b * b - 4 * a * c
      if (discriminant >= 0) {
        const roots = Array.from(
          new Set([(-b - Math.sqrt(discriminant)) / (2 * a), (-b + Math.sqrt(discriminant)) / (2 * a)]),
        ).sort((left, right) => left - right)
        roots.forEach((root, i) => {
          mark(root, 0, color('--chalk'), `root ${formatNumber(root)}`, roots.length > 1 && i === 0 ? 'right' : 'left')
        })
      }
      mark(-b / (2 * a), c - (b * b) / (4 * a), color('--primary'), 'turning point')
    } else if (b !== 0) {
      mark(-c / b, 0, color('--chalk'), 'root')
    }
  }, [a, b, c, extra, guess, picking])

  function locate(event: React.PointerEvent<HTMLCanvasElement>): [number, number] {
    const rect = event.currentTarget.getBoundingClientRect()
    const x = ((event.clientX - rect.left) * VIEW_W) / rect.width
    const y = ((event.clientY - rect.top) * VIEW_H) / rect.height
    return [round2((x - OX) / UNIT), round2((OY - y) / UNIT)]
  }

  return (
    <div>
      <canvas
        ref={canvasRef}
        width={VIEW_W}
        height={VIEW_H}
        role="img"
        aria-label={
          picking ? 'Blank coordinate grid for your turning-point prediction' : `Graph of ${formatQuadratic(a, b, c)}`
        }
        className="block w-full cursor-crosshair touch-manipulation border-2 border-border bg-screen"
        style={{ aspectRatio: `${VIEW_W} / ${VIEW_H}` }}
        onPointerMove={(event) => setPointer(locate(event))}
        onPointerLeave={() => setPointer(null)}
        onPointerDown={(event) => {
          if (!picking) return
          const [x, y] = locate(event)
          onPick(x, y)
        }}
      />
      <div className="mt-2 flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-[12px] leading-relaxed text-muted">
        <span>
          {pointer
            ? `cursor · x = ${formatNumber(pointer[0])}, y = ${formatNumber(pointer[1])}`
            : picking
              ? 'Tap the grid to place your guess'
              : 'Move over the graph to read coordinates'}
        </span>
        <span className="font-display text-[8px] tracking-[0.14em] uppercase">
          {picking ? 'Grid only · read the equation' : 'Squares · y-intercept, roots, turning point'}
        </span>
      </div>
    </div>
  )
}
