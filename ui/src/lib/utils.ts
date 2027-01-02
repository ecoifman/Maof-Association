import { clsx, type ClassValue } from 'clsx'
import { twMerge } from 'tailwind-merge'

// A file's name as people read it: without the extension, which would
// otherwise land at the visual start of a Hebrew name.
export function fileTitle(name: string) {
  return name.replace(/\.[A-Za-z0-9]{2,4}$/, '')
}
export function fileExt(name: string) {
  const m = name.match(/\.([A-Za-z0-9]{2,4})$/)
  return m ? m[1].toUpperCase() : ''
}

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs))
}
