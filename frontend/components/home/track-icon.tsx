import { Code2, Languages, Mic, SquareFunction } from 'lucide-react'
import type { TrackId } from '@/lib/academy-data'

export function TrackIcon({ id, className }: { id: TrackId; className?: string }) {
  if (id === 'kannada') return <Languages className={className} aria-hidden="true" />
  if (id === 'maths') return <SquareFunction className={className} aria-hidden="true" />
  if (id === 'public_speaking') return <Mic className={className} aria-hidden="true" />
  return <Code2 className={className} aria-hidden="true" />
}
