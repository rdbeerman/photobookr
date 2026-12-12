import type { Theme } from '@/types'

/**
 * Whether a project picked its own colours. The default black on white is
 * treated as "no choice", so it can follow the system's light or dark setting.
 */
export function hasCustomColors({ background, foreground }: Theme): boolean {
  const is = (color: string, ...defaults: string[]) => defaults.includes(color.toLowerCase())
  return !is(background, '#ffffff', '#fff') || !is(foreground, '#000000', '#000')
}
