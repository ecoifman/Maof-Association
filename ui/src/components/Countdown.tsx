import { useEffect, useState } from 'react'
import { AnimatePresence, motion } from 'motion/react'

import { clock, type Session } from '@/lib/store'

/** Seconds left in the session, ticking every second between the 5 s polls. */
export function useRemaining(session: Session, readAt: number) {
  const timed = !!session.package && session.remaining_sec >= 0
  const [now, setNow] = useState(Date.now())
  useEffect(() => {
    if (!timed) return
    setNow(Date.now())
    const id = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(id)
  }, [timed, readAt])
  if (!timed) return -1
  return Math.max(0, session.remaining_sec - Math.max(0, Math.floor((now - readAt) / 1000)))
}

/** m:ss whose digits roll when they change. */
export function Countdown({ sec }: { sec: number }) {
  const text = clock(sec)
  return (
    <span dir="ltr" className="inline-flex font-medium tabular-nums" role="timer" aria-label={text}>
      {[...text].map((ch, i) => (
        <span key={text.length - i} className="relative inline-flex h-[1.5em] overflow-hidden" aria-hidden="true">
          <AnimatePresence initial={false} mode="popLayout">
            <motion.span
              key={ch}
              className="inline-block"
              initial={{ y: '70%', opacity: 0 }}
              animate={{ y: 0, opacity: 1 }}
              exit={{ y: '-70%', opacity: 0 }}
              transition={{ duration: 0.22, ease: 'easeOut' }}
            >
              {ch}
            </motion.span>
          </AnimatePresence>
        </span>
      ))}
    </span>
  )
}

/** "closes in 12:34" with the live countdown in place of {t}. */
export function ClosesIn({ sec, template }: { sec: number; template: string }) {
  const [before, after = ''] = template.split('{t}')
  return (
    <span className="whitespace-nowrap">
      {before}
      <Countdown sec={sec} />
      {after}
    </span>
  )
}
