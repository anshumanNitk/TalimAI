'use client'

import { useEffect, useState } from 'react'

/**
 * Learner language selection.
 *
 * Default is English. If the learner picks a language, that language is used
 * for model understanding (they are being tested on it). Persisted in
 * localStorage so it survives refreshes.
 */

export interface LanguageOption {
  code: string // BCP-47-ish code used by Sarvam (e.g. kn-IN)
  label: string
  short: string
}

export const LANGUAGES: LanguageOption[] = [
  { code: 'en-IN', label: 'English', short: 'EN' },
  { code: 'kn-IN', label: 'Kannada', short: 'KN' },
  { code: 'hi-IN', label: 'Hindi', short: 'HI' },
  { code: 'ta-IN', label: 'Tamil', short: 'TA' },
  { code: 'te-IN', label: 'Telugu', short: 'TE' },
  { code: 'ml-IN', label: 'Malayalam', short: 'ML' },
  { code: 'mr-IN', label: 'Marathi', short: 'MR' },
  { code: 'bn-IN', label: 'Bengali', short: 'BN' },
  { code: 'gu-IN', label: 'Gujarati', short: 'GU' },
]

const STORAGE_KEY = 'talim.language'
const DEFAULT_CODE = 'en-IN'

export function getStoredLanguage(): string {
  if (typeof window === 'undefined') return DEFAULT_CODE
  return window.localStorage.getItem(STORAGE_KEY) || DEFAULT_CODE
}

export function setStoredLanguage(code: string): void {
  if (typeof window === 'undefined') return
  window.localStorage.setItem(STORAGE_KEY, code)
}

export function languageLabel(code: string): string {
  return LANGUAGES.find((l) => l.code === code)?.label ?? 'English'
}

/** React hook returning the current language code and a setter. */
export function useLanguage(): [string, (code: string) => void] {
  const [code, setCode] = useState<string>(DEFAULT_CODE)

  useEffect(() => {
    setCode(getStoredLanguage())
  }, [])

  function update(next: string) {
    setCode(next)
    setStoredLanguage(next)
  }

  return [code, update]
}
