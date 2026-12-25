'use client'

import { useEffect, useState } from 'react'
import { Tag } from '@/components/kit'

const PRICE = 40
const MAX_CUPS = 3
const W = 300
const H = 196
const ORIGIN_X = 42
const ORIGIN_Y = 164
const PLOT_W = 238
const PLOT_H = 140
const MAX_Y = 140
const MAX_X = 3.4

const px = (cups: number) => ORIGIN_X + (cups / MAX_X) * PLOT_W
const py = (rupees: number) => ORIGIN_Y - (rupees / MAX_Y) * PLOT_H

export function MathTool() {
  const [cups, setCups] = useState(1)

  useEffect(() => {
    const id = setInterval(() => setCups((c) => (c >= MAX_CUPS ? 1 : c + 1)), 1600)
    return () => clearInterval(id)
  }, [])

  const total = cups * PRICE

  return (
    <section className="animate-rise border-2 border-border-strong bg-screen pixel-shadow" aria-label="Maths tool: the bill">
      <div className="flex items-center justify-between gap-2 border-b-2 border-border bg-surface px-3 py-2.5">
        <Tag tone="primary">Tool · Maths</Tag>
        <span className="font-display text-[9px] tracking-[0.14em] text-accent uppercase">Live</span>
      </div>

      <div className="p-3">
        <div className="flex items-end justify-between gap-2">
          <div>
            <p className="font-display text-[9px] tracking-[0.14em] text-muted uppercase">The bill</p>
            <p className="mt-1.5 font-display text-xl text-primary">y = 40x</p>
          </div>
          <div className="text-right">
            <p className="font-display text-[9px] tracking-[0.14em] text-muted uppercase">Total</p>
            <p className="mt-1 font-display text-lg text-chalk">₹{total}</p>
          </div>
        </div>

        <svg viewBox={`0 0 ${W} ${H}`} className="mt-3 w-full" role="img" aria-label={`Line graph: total bill is ${total} rupees for ${cups} coffees`}>
          <rect x="0" y="0" width={W} height={H} fill="var(--screen)" />

          {[1, 2, 3].map((v) => (
            <line
              key={`vx-${v}`}
              x1={px(v)}
              y1="14"
              x2={px(v)}
              y2={ORIGIN_Y}
              stroke="var(--border)"
              strokeWidth="1"
              strokeDasharray="2 4"
            />
          ))}
          {[40, 80, 120].map((v) => (
            <line
              key={`hz-${v}`}
              x1={ORIGIN_X}
              y1={py(v)}
              x2={W - 8}
              y2={py(v)}
              stroke="var(--border)"
              strokeWidth="1"
              strokeDasharray="2 4"
            />
          ))}

          <line x1={ORIGIN_X} y1={ORIGIN_Y} x2={W - 8} y2={ORIGIN_Y} stroke="var(--border-strong)" strokeWidth="2" />
          <line x1={ORIGIN_X} y1={ORIGIN_Y} x2={ORIGIN_X} y2="12" stroke="var(--border-strong)" strokeWidth="2" />

          {[1, 2, 3].map((v) => (
            <text
              key={`tx-${v}`}
              x={px(v)}
              y={ORIGIN_Y + 14}
              textAnchor="middle"
              fontSize="9"
              fill="var(--muted)"
              fontFamily="var(--font-mono)"
            >
              {v}
            </text>
          ))}
          {[40, 80, 120].map((v) => (
            <text
              key={`ty-${v}`}
              x={ORIGIN_X - 8}
              y={py(v) + 3}
              textAnchor="end"
              fontSize="9"
              fill="var(--muted)"
              fontFamily="var(--font-mono)"
            >
              {v}
            </text>
          ))}

          <line
            x1={px(0)}
            y1={py(0)}
            x2={px(3)}
            y2={py(120)}
            stroke="var(--primary)"
            strokeWidth="3"
            strokeDasharray="460"
            strokeDashoffset="460"
            style={{ animation: 'drawline 0.9s steps(12, end) forwards' }}
          />

          {[1, 2, 3].map((v) => (
            <rect
              key={`pt-${v}`}
              x={px(v) - 3}
              y={py(v * PRICE) - 3}
              width="6"
              height="6"
              fill={v <= cups ? 'var(--accent)' : 'var(--border-strong)'}
            />
          ))}

          <g style={{ transform: `translate(${px(cups)}px, ${py(total)}px)`, transition: 'transform 420ms steps(5, end)' }}>
            <rect x="-6" y="-6" width="12" height="12" fill="var(--primary)" />
            <rect x="-2" y="-2" width="4" height="4" fill="var(--primary-foreground)" />
          </g>

          <line
            x1={px(cups)}
            y1={py(total)}
            x2={px(cups)}
            y2={ORIGIN_Y}
            stroke="var(--primary)"
            strokeWidth="1"
            strokeDasharray="2 3"
            opacity="0.75"
          />
          <line
            x1={ORIGIN_X}
            y1={py(total)}
            x2={px(cups)}
            y2={py(total)}
            stroke="var(--primary)"
            strokeWidth="1"
            strokeDasharray="2 3"
            opacity="0.75"
          />
        </svg>

        <div className="mt-2 grid grid-cols-3 gap-1.5" aria-hidden="true">
          {[1, 2, 3].map((v) => (
            <div
              key={v}
              className={
                v === cups
                  ? 'border-2 border-primary bg-surface-2 px-2 py-1.5 text-center'
                  : 'border-2 border-border bg-surface px-2 py-1.5 text-center'
              }
            >
              <p className="font-display text-[9px] tracking-[0.1em] text-muted uppercase">
                {v} {v === 1 ? 'cup' : 'cups'}
              </p>
              <p className={v === cups ? 'font-display text-[12px] text-primary' : 'font-display text-[12px] text-foreground'}>
                ₹{v * PRICE}
              </p>
            </div>
          ))}
        </div>

        <p className="mt-2.5 text-center text-[12px] leading-relaxed text-muted">
          <span className="text-chalk">Total = 40 × coffees.</span> The graph climbs ₹40 per cup.
        </p>
      </div>
    </section>
  )
}
