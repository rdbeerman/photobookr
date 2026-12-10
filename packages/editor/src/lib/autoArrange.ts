// Turns an ordered list of photos into spreads, following how photobooks are
// usually laid out: landscapes and squares get a page each, portraits go two to
// a page, and a panorama gets a whole spread.
//
// No runtime imports, so it can be tested on its own.

export interface ArrangePhoto {
  id: string
  filename: string
  ratio: number
  takenAt?: string
}

export interface ArrangedSpread {
  /** One page across the whole spread, instead of two */
  wide: boolean
  pages: string[][]
}

const PORTRAIT = 0.87
const LANDSCAPE = 1.15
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

/** The first landscape photo makes the best cover. */
export function pickCover(photos: ArrangePhoto[]): ArrangePhoto | undefined {
  return photos.find((p) => p.ratio > LANDSCAPE) ?? photos[0]
}

export function arrangeSpreads(photos: ArrangePhoto[]): ArrangedSpread[] {
  const queue = [...photos]
  const spreads: ArrangedSpread[] = []
  let pages: string[][] = []
  // Panoramas that arrived while a spread was half full
  let waiting: ArrangedSpread[] = []

  const flush = () => {
    if (pages.length) spreads.push({ wide: false, pages: [pages[0]!, pages[1] ?? []] })
    spreads.push(...waiting)
    pages = []
    waiting = []
  }

  const addPage = (ids: string[]) => {
    pages.push(ids)
    if (pages.length === 2) flush()
  }

  while (queue.length) {
    const photo = queue.shift()!

    if (photo.ratio >= PANORAMA) {
      if (queue[0] && queue[0].ratio >= PANORAMA) {
        addPage([photo.id, queue.shift()!.id]) // two panoramas stack nicely
      } else {
        const wide = { wide: true, pages: [[photo.id]] }
        if (pages.length) waiting.push(wide)
        else spreads.push(wide)
      }
    } else if (photo.ratio < PORTRAIT) {
      const partner = queue.slice(0, LOOKAHEAD).findIndex((p) => p.ratio < PORTRAIT)
      addPage(partner >= 0 ? [photo.id, queue.splice(partner, 1)[0]!.id] : [photo.id])
    } else {
      addPage([photo.id])
    }
  }

  flush()
  return spreads
}
