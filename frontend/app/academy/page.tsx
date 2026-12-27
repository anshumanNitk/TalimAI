import type { Metadata } from 'next'
import { AcademyApp } from '@/components/academy-app'
import { AuthGate } from '@/components/auth-gate'
import type { TrackId } from '@/lib/academy-data'

const TRACK_IDS: TrackId[] = ['kannada', 'maths', 'coding', 'public_speaking']

export const metadata: Metadata = {
  title: 'Enter the Academy — Talim Academy',
  description: 'Meet Sage, pick your track and start your first live lesson.',
}

function parseTrack(value: string | string[] | undefined): TrackId | undefined {
  const track = Array.isArray(value) ? value[0] : value
  return TRACK_IDS.find((id) => id === track)
}

export default async function AcademyPage({
  searchParams,
}: {
  searchParams: Promise<{ track?: string | string[] }>
}) {
  const params = await searchParams
  return (
    <div className="min-h-dvh">
      <AuthGate>
        <AcademyApp initialTrack={parseTrack(params.track)} />
      </AuthGate>
    </div>
  )
}
