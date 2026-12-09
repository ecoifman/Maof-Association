import { useEffect } from 'react'
import { MotionConfig } from 'motion/react'

import { AddHeadsetDialog, ConfirmDialog, HeadsetDialog } from '@/components/Dialogs'
import { Fleet } from '@/components/Fleet'
import { Header } from '@/components/Header'
import { SidePanel } from '@/components/SidePanel'
import { Toast } from '@/components/Toast'
import { TooltipProvider } from '@/components/ui/tooltip'
import { VisorDefs } from '@/components/Visor'
import { useShots } from '@/lib/shots'
import { useStore } from '@/lib/store'

export default function App() {
  const s = useStore()
  const shots = useShots(s.fleet)
  useEffect(() => {
    document.documentElement.lang = s.lang
    document.documentElement.dir = s.lang === 'he' ? 'rtl' : 'ltr'
  }, [s.lang])
  return (
    <MotionConfig reducedMotion="user">
      <TooltipProvider>
        <VisorDefs />
        <div className="mx-auto max-w-[1320px] px-4 pt-5 pb-28 sm:px-6">
          <Header s={s} />
          <div className="grid grid-cols-1 items-start gap-6 min-[941px]:grid-cols-[minmax(340px,420px)_minmax(0,1fr)]">
            <SidePanel s={s} />
            <Fleet s={s} shots={shots} />
          </div>
        </div>
        <ConfirmDialog s={s} />
        <AddHeadsetDialog s={s} />
        <HeadsetDialog s={s} shots={shots} />
        <Toast toast={s.toast} />
      </TooltipProvider>
    </MotionConfig>
  )
}
