import Link from 'next/link'
import { ArrowRight } from 'lucide-react'
import { Logo, pixelButtonClasses } from '@/components/kit'

export function HomeHeader() {
  return (
    <header className="sticky top-0 z-50 border-b-2 border-border bg-background/85 backdrop-blur-md">
      <div className="mx-auto flex h-14 max-w-6xl items-center justify-between gap-3 px-5 md:px-8">
        <Logo />
        <div className="flex items-center gap-3">
          <span className="hidden items-center gap-2 font-display text-[9px] tracking-[0.18em] text-muted uppercase sm:flex">
            <span className="size-1.5 bg-accent motion-safe:animate-blink" aria-hidden="true" />
            Sage is in
          </span>
          <Link href="/academy" className={pixelButtonClasses({ size: 'sm' })}>
            Enter
            <ArrowRight className="size-3.5" aria-hidden="true" />
          </Link>
        </div>
      </div>
    </header>
  )
}
