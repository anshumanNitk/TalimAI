import type { Metadata } from 'next'
import { HomePage } from '@/components/home/home-page'

export const metadata: Metadata = {
  title: 'Talim Academy — Learn Kannada, Maths & Coding with Sage',
  description:
    'A pixel-art teacher who teaches one real skill live on the board, tests you in two minutes, then drops you into real life to prove it. Try a question — no signup.',
  openGraph: {
    title: 'Talim Academy — Learn it tonight. Use it tomorrow.',
    description:
      'Sage teaches live on the board, tests you in two minutes, then proves it in real-life Gyms.',
    type: 'website',
  },
}

export default function Page() {
  return <HomePage />
}
