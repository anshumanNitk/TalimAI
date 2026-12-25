import type { KeyboardEvent } from 'react'
import type { TrackId } from '@/lib/academy-data'

export function handleTrackTabKeys(
  event: KeyboardEvent<HTMLButtonElement>,
  order: readonly TrackId[],
  current: TrackId,
  select: (id: TrackId) => void,
  idPrefix: string,
  orientation: 'horizontal' | 'vertical' = 'horizontal',
) {
  const previous = orientation === 'vertical' ? ['ArrowUp', 'ArrowLeft'] : ['ArrowLeft', 'ArrowUp']
  const next = orientation === 'vertical' ? ['ArrowDown', 'ArrowRight'] : ['ArrowRight', 'ArrowDown']
  let index: number | null = null
  const currentIndex = order.indexOf(current)

  if (next.includes(event.key)) index = (currentIndex + 1) % order.length
  else if (previous.includes(event.key)) index = (currentIndex - 1 + order.length) % order.length
  else if (event.key === 'Home') index = 0
  else if (event.key === 'End') index = order.length - 1

  if (index === null) return
  event.preventDefault()
  const target = order[index]
  select(target)
  document.getElementById(`${idPrefix}-${target}`)?.focus()
}
