'use client'

import { useEffect, useState } from 'react'
import { ArrowRight, LogIn, UserPlus } from 'lucide-react'
import { api } from '@/lib/api'
import { Logo, PixelButton, SageFace } from '@/components/kit'
import { cn } from '@/lib/utils'

/**
 * Auth gate: requires a real session before entering the Academy.
 * Uses HttpOnly cookie sessions (no tokens in JS).
 */
export function AuthGate({ children }: { children: React.ReactNode }) {
  const [status, setStatus] = useState<'loading' | 'authed' | 'anon'>('loading')
  const [mode, setMode] = useState<'login' | 'register'>('login')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    void (async () => {
      try {
        await api.me()
        setStatus('authed')
      } catch {
        setStatus('anon')
      }
    })()
  }, [])

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    if (busy) return
    setBusy(true)
    setError(null)
    try {
      if (mode === 'register') await api.register(email.trim(), password)
      else await api.login(email.trim(), password)
      setStatus('authed')
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Authentication failed.')
    } finally {
      setBusy(false)
    }
  }

  if (status === 'loading') {
    return (
      <div className="flex min-h-dvh items-center justify-center bg-background">
        <p className="font-display text-[10px] tracking-[0.16em] text-muted uppercase">Loading…</p>
      </div>
    )
  }

  if (status === 'authed') return <>{children}</>

  return (
    <div className="relative flex min-h-dvh items-center justify-center overflow-hidden bg-background px-4">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src="/scenes/onboarding.png"
        alt=""
        className="pointer-events-none absolute inset-0 h-full w-full object-cover opacity-40"
      />
      <div className="pointer-events-none absolute inset-0 bg-gradient-to-b from-background/80 via-background/40 to-background/95" />
      <div className="relative z-10 w-full max-w-md border-2 border-primary bg-surface/95 p-6 pixel-shadow-lg backdrop-blur-sm">
        <div className="flex items-center justify-between">
          <Logo />
          <SageFace size="sm" />
        </div>
        <h1 className="mt-5 font-display text-lg leading-relaxed text-foreground uppercase">
          {mode === 'login' ? 'Welcome back' : 'Join Talim'}
        </h1>
        <p className="mt-1.5 text-[13px] leading-relaxed text-muted">
          {mode === 'login'
            ? 'Sign in to continue your learning path.'
            : 'Create an account to start learning with Sage.'}
        </p>

        <form onSubmit={submit} className="mt-5 flex flex-col gap-3">
          <label className="flex flex-col gap-1.5">
            <span className="font-display text-[9px] tracking-[0.14em] text-muted uppercase">Email</span>
            <input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
              autoComplete="email"
              className="h-10 border-2 border-border-strong bg-background px-3 text-sm text-foreground focus:border-primary focus:outline-none"
            />
          </label>
          <label className="flex flex-col gap-1.5">
            <span className="font-display text-[9px] tracking-[0.14em] text-muted uppercase">Password</span>
            <input
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
              minLength={6}
              autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
              className="h-10 border-2 border-border-strong bg-background px-3 text-sm text-foreground focus:border-primary focus:outline-none"
            />
          </label>
          {error && <p className="text-[12px] leading-relaxed text-destructive">{error}</p>}
          <PixelButton type="submit" size="lg" disabled={busy} className="mt-1 w-full">
            {mode === 'login' ? <LogIn className="size-3.5" /> : <UserPlus className="size-3.5" />}
            {busy ? 'Please wait…' : mode === 'login' ? 'Sign in' : 'Create account'}
            <ArrowRight className="size-3.5" />
          </PixelButton>
        </form>

        <button
          type="button"
          onClick={() => {
            setMode(mode === 'login' ? 'register' : 'login')
            setError(null)
          }}
          className={cn(
            'mt-4 w-full cursor-pointer text-center font-display text-[9px] tracking-[0.14em] text-muted uppercase hover:text-primary',
          )}
        >
          {mode === 'login' ? 'New here? Create an account' : 'Already have an account? Sign in'}
        </button>
      </div>
    </div>
  )
}
