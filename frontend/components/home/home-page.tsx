import { Logo } from '@/components/kit'
import { HomeHeader } from '@/components/home/home-header'
import { HomeHero } from '@/components/home/home-hero'
import { HomeTaster } from '@/components/home/home-taster'
import { HomePotential } from '@/components/home/home-potential'
import { HomeGyms } from '@/components/home/home-gyms'
import { HomeFinale } from '@/components/home/home-finale'

export function HomePage() {
  return (
    <div className="min-h-dvh bg-background">
      <HomeHeader />
      <main>
        <HomeHero />
        <HomeTaster />
        <HomePotential />
        <HomeGyms />
        <HomeFinale />
      </main>
      <footer className="border-t-2 border-border bg-background">
        <div className="mx-auto flex max-w-6xl flex-col items-start justify-between gap-4 px-5 py-6 sm:flex-row sm:items-center md:px-8">
          <Logo />
          <p className="font-display text-[9px] leading-relaxed tracking-[0.14em] text-muted uppercase">
            One teacher · three subjects · real life to prove it
          </p>
        </div>
      </footer>
    </div>
  )
}
