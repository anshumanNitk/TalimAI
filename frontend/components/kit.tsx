import type { ButtonHTMLAttributes, HTMLAttributes, ReactNode } from 'react'
import { cn } from '@/lib/utils'

export function LogoMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 7 7" className={cn('size-4', className)} aria-hidden="true" shapeRendering="crispEdges">
      <rect x="3" y="0" width="1" height="1" fill="currentColor" />
      <rect x="2" y="1" width="3" height="1" fill="currentColor" />
      <rect x="1" y="2" width="5" height="1" fill="currentColor" />
      <rect x="0" y="3" width="7" height="1" fill="currentColor" />
      <rect x="1" y="4" width="5" height="1" fill="currentColor" />
      <rect x="2" y="5" width="3" height="1" fill="currentColor" />
      <rect x="3" y="6" width="1" height="1" fill="currentColor" />
    </svg>
  )
}

export function Logo({ compact = false }: { compact?: boolean }) {
  return (
    <div className="flex items-center gap-2.5">
      <span className="flex size-8 items-center justify-center border-2 border-primary bg-primary text-primary-foreground pixel-shadow-sm">
        <LogoMark className="size-4" />
      </span>
      {!compact && (
        <span className="font-display text-[13px] leading-none tracking-wide text-foreground">
          TALIM
          <br />
          <span className="text-muted">ACADEMY</span>
        </span>
      )}
    </div>
  )
}

export function SectionLabel({
  children,
  className,
  as: Tag = 'p',
}: {
  children: ReactNode
  className?: string
  as?: 'p' | 'span' | 'h2' | 'div'
}) {
  return (
    <Tag className={cn('font-display text-[10px] leading-none tracking-[0.18em] text-muted uppercase', className)}>
      {children}
    </Tag>
  )
}

type PixelButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: 'primary' | 'ghost' | 'accent' | 'dark' | 'danger'
  size?: 'sm' | 'md' | 'lg'
}

const BUTTON_VARIANTS: Record<NonNullable<PixelButtonProps['variant']>, string> = {
  primary: 'border-primary bg-primary text-primary-foreground hover:brightness-110',
  accent: 'border-accent bg-accent text-accent-foreground hover:brightness-110',
  ghost: 'border-border-strong bg-surface text-foreground hover:border-primary hover:text-primary',
  dark: 'border-border bg-transparent text-muted hover:border-border-strong hover:text-foreground',
  danger: 'border-destructive bg-destructive text-primary-foreground hover:brightness-110',
}

const BUTTON_SIZES: Record<NonNullable<PixelButtonProps['size']>, string> = {
  sm: 'h-8 gap-1.5 px-2.5 text-[10px]',
  md: 'h-10 gap-2 px-4 text-[11px]',
  lg: 'h-12 gap-2.5 px-5 text-xs',
}

export function pixelButtonClasses({
  variant = 'primary',
  size = 'md',
  className,
}: {
  variant?: NonNullable<PixelButtonProps['variant']>
  size?: NonNullable<PixelButtonProps['size']>
  className?: string
} = {}) {
  return cn(
    'inline-flex shrink-0 cursor-pointer items-center justify-center border-2 font-display tracking-wide uppercase select-none pixel-shadow-sm transition-[translate,box-shadow,filter,border-color,color] duration-75 active:translate-x-[2px] active:translate-y-[2px] active:shadow-none disabled:pointer-events-none disabled:opacity-40',
    BUTTON_VARIANTS[variant],
    BUTTON_SIZES[size],
    className,
  )
}

export function PixelButton({ variant = 'primary', size = 'md', className, type = 'button', ...props }: PixelButtonProps) {
  return <button type={type} className={pixelButtonClasses({ variant, size, className })} {...props} />
}

export function Panel({ className, children, ...props }: HTMLAttributes<HTMLDivElement>) {
  return (
    <div className={cn('border-2 border-border-strong bg-surface pixel-shadow', className)} {...props}>
      {children}
    </div>
  )
}

export function Tag({
  children,
  tone = 'muted',
  className,
}: {
  children: ReactNode
  tone?: 'muted' | 'primary' | 'accent' | 'danger'
  className?: string
}) {
  const tones = {
    muted: 'border-border-strong bg-surface-2 text-muted',
    primary: 'border-primary bg-primary text-primary-foreground',
    accent: 'border-accent bg-accent text-accent-foreground',
    danger: 'border-destructive bg-destructive text-primary-foreground',
  }
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 border px-1.5 py-1 font-display text-[9px] leading-none tracking-[0.12em] uppercase',
        tones[tone],
        className,
      )}
    >
      {children}
    </span>
  )
}

export function Equalizer({
  active,
  bars = 4,
  className,
  barClassName,
}: {
  active: boolean
  bars?: number
  className?: string
  barClassName?: string
}) {
  return (
    <span className={cn('inline-flex h-4 items-end gap-[3px]', className)} aria-hidden="true">
      {Array.from({ length: bars }).map((_, i) => (
        <span
          key={i}
          className={cn(
            'w-[3px] origin-bottom bg-primary',
            active ? 'animate-eq' : 'h-1 scale-y-100 bg-border-strong',
            barClassName,
          )}
          style={
            active
              ? { height: `${10 + ((i * 5) % 7)}px`, animationDelay: `${i * 90}ms`, animationDuration: `${480 + i * 70}ms` }
              : undefined
          }
        />
      ))}
    </span>
  )
}

export function SegmentedBar({ value, segments = 5, className }: { value: number; segments?: number; className?: string }) {
  const filled = Math.round((Math.min(Math.max(value, 0), 1) * segments))
  return (
    <span className={cn('inline-flex items-center gap-[3px]', className)} aria-hidden="true">
      {Array.from({ length: segments }).map((_, i) => (
        <span
          key={i}
          className={cn('h-2.5 w-3.5 border', i < filled ? 'border-accent bg-accent' : 'border-border bg-surface-2')}
        />
      ))}
    </span>
  )
}

export function Avatar({
  src,
  alt,
  size = 'md',
  className,
}: {
  src: string
  alt: string
  size?: 'sm' | 'md' | 'lg'
  className?: string
}) {
  const sizes = { sm: 'size-7', md: 'size-9', lg: 'size-12' }
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={src}
      alt={alt}
      width={96}
      height={96}
      className={cn('pixelated shrink-0 border-2 border-border-strong bg-surface-2 object-cover', sizes[size], className)}
    />
  )
}

export function SageFace({ size = 'sm', className }: { size?: 'sm' | 'md'; className?: string }) {
  const sizes = { sm: 'size-10', md: 'size-14' }
  return (
    <span
      className={cn(
        'relative inline-flex shrink-0 items-start justify-center overflow-hidden border-2 border-primary bg-surface-2 pixel-shadow-sm',
        sizes[size],
        className,
      )}
    >
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src="/sage.webp"
        alt=""
        className="pixelated absolute top-0 left-1/2 h-[235%] w-auto max-w-none -translate-x-1/2"
      />
    </span>
  )
}
