// Keyboard shortcuts for the editor.

import { useEffect } from 'react'
import { useProjectStore } from '@/store'
import { parsePosition } from './layout'
import { SAVE_SHORTCUT_EVENT } from './projectActions'
import { confirmRemovePhoto, isDialogOpen } from '@/lib/dialogs'

const MAX_ZOOM = 3
const ZOOM_STEP = 0.1
const NUDGE = 2 // percent of the hidden part of a photo
const BIG_NUDGE = 10

const ARROWS: Record<string, [number, number]> = {
  ArrowLeft: [1, 0],
  ArrowRight: [-1, 0],
  ArrowUp: [0, 1],
  ArrowDown: [0, -1],
}

const clamp = (value: number, min: number, max: number) =>
  Math.round(Math.max(min, Math.min(max, value)) * 100) / 100

export function useShortcuts(enabled: boolean) {
  useEffect(() => {
    if (!enabled) return
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [enabled])
}

function handleKeyDown(e: KeyboardEvent) {
  // An open dialog owns the keyboard (Enter, Escape, Tab)
  if (isDialogOpen()) return

  const key = e.key.length === 1 ? e.key.toLowerCase() : e.key
  const command = e.metaKey || e.ctrlKey

  if (command && !e.altKey && key === 's') {
    // Books save as they change; this only keeps the browser from saving the page
    e.preventDefault()
    window.dispatchEvent(new Event(SAVE_SHORTCUT_EVENT))
    return
  }

  // Text fields keep their own keys, including undo
  const target = e.target as HTMLElement
  if (target.matches('input:not([type=range]):not([type=checkbox]), textarea, select')) return

  const store = useProjectStore.getState()

  if (command) {
    if (e.altKey) return
    if (key === 'z') {
      e.preventDefault()
      if (e.shiftKey) store.redo()
      else store.undo()
    } else if (key === 'y') {
      e.preventDefault()
      store.redo()
    }
    return
  }

  const { project, editor } = store
  const spread = project?.spreads[editor.currentSpreadIndex]
  if (!project || !spread) return

  const placements = spread.pages.flatMap((page) =>
    page.images.map((placement) => ({ pageId: page.id, placement }))
  )
  const selected = placements.find((p) => p.placement.id === editor.selectedPlacementId)

  const select = (index: number) => {
    const next = placements[(index + placements.length) % placements.length]
    if (!next) return
    store.setSelectedPlacement(next.placement.id)
    store.setSelectedImage(next.placement.imageId)
  }
  const deselect = () => {
    store.setSelectedPlacement(null)
    store.setSelectedImage(null)
  }
  const goTo = (index: number) => {
    store.setCurrentSpread(Math.max(0, Math.min(project.spreads.length - 1, index)))
    store.setSelectedImage(null)
  }

  // Alt is left alone so browser shortcuts like Alt+Left keep working. [ and ]
  // need it on some keyboard layouts.
  if (e.altKey && key !== '[' && key !== ']') return

  if (key === 'Delete' || key === 'Backspace') {
    e.preventDefault()
    if (e.repeat) return // holding the key shouldn't delete more than one thing
    if (selected) {
      // On a page: take it off the page, it stays in the library
      store.removeImageFromPage(spread.id, selected.pageId, selected.placement.id)
      deselect()
    } else if (editor.selectedImageId && project.images[editor.selectedImageId]) {
      // In the library: remove it from the book altogether
      const imageId = editor.selectedImageId
      confirmRemovePhoto().then((ok) => {
        if (!ok) return
        useProjectStore.getState().removeImage(imageId)
        deselect()
      })
    }
    return
  }

  if (key === 'Escape') {
    deselect()
    return
  }

  if (key === '[' || key === ']') {
    e.preventDefault()
    const step = key === ']' ? 1 : -1
    const current = selected ? placements.indexOf(selected) : step > 0 ? -1 : 0
    select(current + step)
    return
  }

  const arrow = ARROWS[key]
  if (arrow) {
    // A focused slider uses the arrows itself
    if (target.matches('input[type=range]')) return
    e.preventDefault()
    if (selected) {
      const { x, y } = parsePosition(selected.placement.crop.position)
      const step = e.shiftKey ? BIG_NUDGE : NUDGE
      store.updateImageCrop(spread.id, selected.pageId, selected.placement.id, {
        position: `${clamp(x + arrow[0] * step, 0, 100)}% ${clamp(y + arrow[1] * step, 0, 100)}%`,
      })
    } else if (arrow[0] !== 0) {
      goTo(editor.currentSpreadIndex - arrow[0])
    }
    return
  }

  if (selected && (key === '+' || key === '=' || key === '-' || key === '0')) {
    e.preventDefault()
    const { zoom } = selected.placement.crop
    store.updateImageCrop(
      spread.id,
      selected.pageId,
      selected.placement.id,
      key === '0'
        ? { zoom: 1, position: '50% 50%' }
        : { zoom: clamp(zoom + (key === '-' ? -ZOOM_STEP : ZOOM_STEP), 1, MAX_ZOOM) }
    )
    return
  }

  if (key === 'Home' || key === 'End') {
    e.preventDefault()
    goTo(key === 'Home' ? 0 : project.spreads.length - 1)
  } else if (key === 'n' && !e.repeat) {
    e.preventDefault()
    store.addSpread()
    store.setCurrentSpread(project.spreads.length) // the new one, at the end
    store.setSelectedImage(null)
  } else if (key === 'p' && !e.repeat) {
    e.preventDefault()
    store.setViewMode('preview')
  }
}
