import { AnimatePresence, motion } from 'motion/react'

import { cn } from '@/lib/utils'
import type { State } from '@/lib/store'

export function Toast({ toast }: { toast: State['toast'] }) {
  return (
    <div
      role="status"
      aria-live="polite"
      className="pointer-events-none fixed inset-x-0 bottom-6 z-[60] flex justify-center px-4"
    >
      <AnimatePresence mode="wait">
        {toast && (
          <motion.div
            key={toast.id}
            initial={{ opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 10 }}
            transition={{ duration: 0.18 }}
            className={cn(
              'max-w-[min(720px,100%)] rounded-md border bg-card px-5 py-3 text-center text-base font-medium',
              toast.kind === 'ok' && 'border-live/60 text-[#b9efd5]',
              toast.kind === 'err' && 'border-destructive/70 text-[#ffc4c0]',
            )}
          >
            {toast.text}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}
