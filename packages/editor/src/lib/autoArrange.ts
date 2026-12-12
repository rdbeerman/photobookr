// Turns an ordered list of photos into spreads, following how photobooks are
// usually laid out: a spread holds two landscapes or squares, up to four
// portraits, or a single panorama.
//
// No runtime imports, so it can be tested on its own.

export interface ArrangePhoto {
  id: string
  filename: string
  ratio: number
  takenAt?: string
}

const PORTRAIT = 0.87
const PANORAMA = 1.9
/** How far ahead to look for a second portrait, to keep the order nearly intact */
const LOOKAHEAD = 2

/**
 * By capture time when every photo has one. Scans and exports often don't, and
 * mixing the two would scramble the order, so otherwise sort by filename.
 */
export function sortPhotos<T extends ArrangePhoto>(photos: T[]): T[] {
  const byName = (a: T, b: T) => a.filename.localeCompare(b.filename, undefined, { numeric: true })
  const allDated = photos.every((p) => p.takenAt)
  return [...photos].sort((a, b) =>
    allDated ? a.takenAt!.localeCompare(b.takenAt!) || byName(a, b) : byName(a, b)
  )
}

/** Returns the photo ids for each spread. */
export function arrangeSpreads(photos: ArrangePhoto[]): string[][] {
  const queue = [...photos]
  const spreads: string[][] = []
  // A spread is filled one half at a time
  let halves: string[][] = []
  // Panoramas that arrived while a spread was half full
  let waiting: string[][] = []

  const flush = () => {
    if (halves.length) spreads.push(halves.flat())
    spreads.push(...waiting)
    halves = []
    waiting = []
  }

  const addHalf = (ids: string[]) => {
    halves.push(ids)
    if (halves.length === 2) flush()
  }

  while (queue.length) {
    const photo = queue.shift()!

    if (photo.ratio >= PANORAMA) {
      if (queue[0] && queue[0].ratio >= PANORAMA) {
        addHalf([photo.id, queue.shift()!.id]) // two panoramas stack nicely
      } else {
        if (halves.length) waiting.push([photo.id])
        else spreads.push([photo.id])
      }
    } else if (photo.ratio < PORTRAIT) {
      const partner = queue.slice(0, LOOKAHEAD).findIndex((p) => p.ratio < PORTRAIT)
      addHalf(partner >= 0 ? [photo.id, queue.splice(partner, 1)[0]!.id] : [photo.id])
    } else {
      addHalf([photo.id])
    }
  }

  flush()
  return spreads
}
