'use client'

import { useEffect, useState } from 'react'

/** Character-by-character reveal for dialogue lines. Call `finish` to skip. */
export function useTypewriter(
  text: string,
  speed = 20,
  resetKey: number | string = 0,
  enabled = true,
) {
  const key = `${text}\u0000${resetKey}`
  const [state, setState] = useState({ key, count: 0 })
  if (state.key !== key) setState({ key, count: 0 })
  const count = state.key === key ? state.count : 0

  useEffect(() => {
    if (!enabled || state.key !== key || state.count >= text.length) return
    const id = setTimeout(
      () => setState((s) => (s.key === key ? { key, count: Math.min(text.length, s.count + 1) } : s)),
      speed,
    )
    return () => clearTimeout(id)
  }, [state, key, text.length, speed, enabled])

  return {
    shown: text.slice(0, count),
    done: count >= text.length,
    finish: () => setState({ key, count: text.length }),
  }
}
