import * as React from 'react'
import { Dialog as DialogPrimitive } from 'radix-ui'
import { AnimatePresence, motion } from 'motion/react'

import { cn } from '@/lib/utils'

// shadcn Dialog, with the open/close animation driven by `motion` instead of
// CSS keyframes (the content is force-mounted inside AnimatePresence).
const OpenContext = React.createContext(false)

function Dialog({ open = false, ...props }: React.ComponentProps<typeof DialogPrimitive.Root>) {
  return (
    <OpenContext.Provider value={open}>
      <DialogPrimitive.Root data-slot="dialog" open={open} {...props} />
    </OpenContext.Provider>
  )
}

function DialogContent({ className, children, ...props }: React.ComponentProps<typeof DialogPrimitive.Content>) {
  const open = React.useContext(OpenContext)
  return (
    <AnimatePresence>
      {open && (
        <DialogPrimitive.Portal forceMount>
          <DialogPrimitive.Overlay asChild forceMount>
            <motion.div
              data-slot="dialog-overlay"
              className="fixed inset-0 z-40 bg-[#0c0a11]/80"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.15 }}
            />
          </DialogPrimitive.Overlay>
          <div className="pointer-events-none fixed inset-0 z-40 grid place-items-center overflow-y-auto p-4">
            <DialogPrimitive.Content asChild forceMount {...props}>
              <motion.div
                data-slot="dialog-content"
                className={cn(
                  'pointer-events-auto w-full max-w-[460px] rounded-xl border bg-card p-5 text-card-foreground sm:p-6',
                  className,
                )}
                initial={{ opacity: 0, y: 12, scale: 0.97 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: 8, scale: 0.98 }}
                transition={{ duration: 0.18, ease: 'easeOut' }}
              >
                {children}
              </motion.div>
            </DialogPrimitive.Content>
          </div>
        </DialogPrimitive.Portal>
      )}
    </AnimatePresence>
  )
}

function DialogTitle({ className, ...props }: React.ComponentProps<typeof DialogPrimitive.Title>) {
  return <DialogPrimitive.Title data-slot="dialog-title" className={cn('text-lg font-semibold', className)} {...props} />
}

function DialogDescription({ className, ...props }: React.ComponentProps<typeof DialogPrimitive.Description>) {
  return (
    <DialogPrimitive.Description
      data-slot="dialog-description"
      className={cn('mt-1 text-base text-muted-foreground', className)}
      {...props}
    />
  )
}

export { Dialog, DialogContent, DialogDescription, DialogTitle }
