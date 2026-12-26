'use client'

import { Globe } from 'lucide-react'
import { LANGUAGES, useLanguage } from '@/lib/language'
import { cn } from '@/lib/utils'

/**
 * Compact language selector. Default English; choosing a language makes the
 * models understand/respond in that language.
 */
export function LanguageSelect({ className }: { className?: string }) {
  const [code, setCode] = useLanguage()

  return (
    <label
      className={cn(
        'inline-flex items-center gap-1.5 border-2 border-border-strong bg-background px-2 py-1.5',
        className,
      )}
      title="Language used for understanding and replies"
    >
      <Globe className="size-3.5 shrink-0 text-muted" aria-hidden="true" />
      <span className="sr-only">Language</span>
      <select
        value={code}
        onChange={(e) => setCode(e.target.value)}
        className="cursor-pointer bg-transparent font-display text-[9px] tracking-[0.1em] text-foreground uppercase focus:outline-none"
      >
        {LANGUAGES.map((l) => (
          <option key={l.code} value={l.code} className="bg-background text-foreground">
            {l.label}
          </option>
        ))}
      </select>
    </label>
  )
}
