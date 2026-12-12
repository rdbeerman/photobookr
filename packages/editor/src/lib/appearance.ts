// The editor's light/dark setting. 'system' follows the operating system;
// the others set data-theme on <html>, which index.css, book.css and
// Tailwind's dark: variant all check. index.html applies the saved choice
// before the first paint.

import { create } from 'zustand'

export type Appearance = 'system' | 'light' | 'dark'

const KEY = 'photobookr-appearance'

function load(): Appearance {
  try {
    const saved = localStorage.getItem(KEY)
    if (saved === 'light' || saved === 'dark') return saved
  } catch {
    // Storage blocked: fall back to the system setting
  }
  return 'system'
}

export const useAppearance = create<{ appearance: Appearance }>(() => ({ appearance: load() }))

export function setAppearance(appearance: Appearance) {
  const root = document.documentElement
  if (appearance === 'system') delete root.dataset.theme
  else root.dataset.theme = appearance
  try {
    if (appearance === 'system') localStorage.removeItem(KEY)
    else localStorage.setItem(KEY, appearance)
  } catch {
    // Applies for this visit only
  }
  useAppearance.setState({ appearance })
}
