import { cn } from '@/lib/utils'

// The signature shape: a headset's front, wide and rounded with a nose notch.
// Drawn in a 200 x 112 box; pictures are clipped to it and a thin ring in the
// state's colour follows the same outline.
const W = 200
const H = 112
const OUTLINE =
  'M28 4H172C188 4 196 14 196 30V76C196 96 184 108 166 108H128C118 108 112 100 106 92C103 88 97 88 94 92C88 100 82 108 72 108H34C16 108 4 96 4 76V30C4 14 12 4 28 4Z'

export type Ring = 'live' | 'warn' | 'alert' | 'info' | 'idle'
const RING: Record<Ring, string> = {
  live: 'var(--live)',
  warn: 'var(--sun)',
  alert: 'var(--destructive)',
  info: 'var(--info)',
  idle: 'var(--input)',
}

/** Rendered once; every visor clips to it. */
export function VisorDefs() {
  return (
    <svg width="0" height="0" className="absolute" aria-hidden="true">
      <defs>
        <clipPath id="visor-clip" clipPathUnits="objectBoundingBox" transform={`scale(${1 / W} ${1 / H})`}>
          <path d={OUTLINE} />
        </clipPath>
      </defs>
    </svg>
  )
}

export function Visor({ src, ring, dim, className }: { src?: string; ring: Ring; dim?: boolean; className?: string }) {
  return (
    <div className={cn('relative w-full', className)} style={{ aspectRatio: `${W} / ${H}` }}>
      <div className="absolute inset-0 bg-[#1c2541]" style={{ clipPath: 'url(#visor-clip)' }}>
        {src && <img src={src} alt="" className={cn('size-full object-cover', dim && 'opacity-40')} />}
      </div>
      <svg viewBox={`0 0 ${W} ${H}`} className="absolute inset-0 size-full" fill="none" aria-hidden="true">
        {!src && (
          <g stroke="rgb(255 255 255 / 0.28)" strokeWidth="1.5" vectorEffect="non-scaling-stroke">
            <circle cx="60" cy="52" r="22" />
            <circle cx="140" cy="52" r="22" />
          </g>
        )}
        <path d={OUTLINE} stroke={RING[ring]} strokeWidth="2" vectorEffect="non-scaling-stroke" />
      </svg>
    </div>
  )
}
