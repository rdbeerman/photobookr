// The single source of truth for where photos go. The editor, thumbnails,
// preview and exported viewer all use it, so they cannot disagree.
//
// Each photo decides its own shape (aspect ratio). An arrangement only says how
// photos sit next to each other; sizes are solved so that every ratio is exact
// and edges line up.
//
// This file must stay free of runtime imports so it can be tested on its own.

import type { CropSettings, ImageAsset, Page, Spread } from '../types'

// Page geometry in abstract units (A4 landscape proportions).
export const PAGE_WIDTH = 2700
export const PAGE_HEIGHT = 2050
const MARGIN = 110
/** Space between photos on a page, unless the page sets its own */
export const DEFAULT_GAP = 80
export const MAX_GAP = 240

export type LayoutNode = number | { dir: 'row' | 'col'; items: LayoutNode[] }

export interface Arrangement {
  id: string
  label: string
  tree: LayoutNode
}

/** One photo covering its whole page, edge to edge. Never picked automatically. */
export const BLEED = 'bleed'

export interface Rect {
  x: number
  y: number
  width: number
  height: number
}

const row = (...items: LayoutNode[]): LayoutNode => ({ dir: 'row', items })
const col = (...items: LayoutNode[]): LayoutNode => ({ dir: 'col', items })

/** All arrangements available for a page holding `count` photos. */
export function getArrangements(count: number): Arrangement[] {
  if (count <= 0) return []
  if (count === 1) {
    return [
      { id: 'single', label: 'Single', tree: 0 },
      { id: BLEED, label: 'Full bleed', tree: 0 },
    ]
  }

  const all = Array.from({ length: count }, (_, i) => i)
  const rest = all.slice(1)
  const list: Arrangement[] = [
    { id: 'row', label: 'Side by side', tree: row(...all) },
    { id: 'col', label: 'Stacked', tree: col(...all) },
  ]

  if (count === 3) {
    list.push(
      { id: 'big-left', label: 'Large left', tree: row(0, col(1, 2)) },
      { id: 'big-right', label: 'Large right', tree: row(col(0, 1), 2) },
      { id: 'big-top', label: 'Large top', tree: col(0, row(1, 2)) },
      { id: 'big-bottom', label: 'Large bottom', tree: col(row(0, 1), 2) },
    )
  }

  if (count >= 4) {
    const half = Math.ceil(count / 2)
    const first = all.slice(0, half)
    const second = all.slice(half)
    list.push(
      { id: 'rows', label: 'Two rows', tree: col(row(...first), row(...second)) },
      { id: 'cols', label: 'Two columns', tree: row(col(...first), col(...second)) },
      { id: 'big-left', label: 'Large left', tree: row(0, col(...rest)) },
      { id: 'big-top', label: 'Large top', tree: col(0, row(...rest)) },
    )
  }

  return list
}

// Every node's width is a linear function of its height: width = a * height + b.
// `b` accounts for the fixed gaps between photos.
interface Shape {
  node: LayoutNode
  a: number
  b: number
  children: Shape[]
}

function solveShape(node: LayoutNode, ratios: number[], gap: number): Shape {
  if (typeof node === 'number') {
    return { node, a: ratios[node] ?? 1, b: 0, children: [] }
  }

  const children = node.items.map((child) => solveShape(child, ratios, gap))
  const gaps = gap * (children.length - 1)

  if (node.dir === 'row') {
    return {
      node,
      a: children.reduce((sum, c) => sum + c.a, 0),
      b: children.reduce((sum, c) => sum + c.b, 0) + gaps,
      children,
    }
  }

  // Column: children share a width w, each with height (w - b) / a.
  const inverse = children.reduce((sum, c) => sum + 1 / c.a, 0)
  const offset = children.reduce((sum, c) => sum + c.b / c.a, 0)
  return { node, a: 1 / inverse, b: (offset - gaps) / inverse, children }
}

function place(
  shape: Shape,
  x: number,
  y: number,
  width: number,
  height: number,
  gap: number,
  out: Rect[]
) {
  const { node, children } = shape
  if (typeof node === 'number') {
    out[node] = { x, y, width, height }
    return
  }

  let cursor = node.dir === 'row' ? x : y
  for (const child of children) {
    if (node.dir === 'row') {
      const w = child.a * height + child.b
      place(child, cursor, y, w, height, gap, out)
      cursor += w + gap
    } else {
      const h = (width - child.b) / child.a
      place(child, x, cursor, width, h, gap, out)
      cursor += h + gap
    }
  }
}

export function pageWidth(page: Pick<Page, 'type'>): number {
  return page.type === 'widepage' ? PAGE_WIDTH * 2 : PAGE_WIDTH
}

const BOX_HEIGHT = PAGE_HEIGHT - MARGIN * 2

/** Largest centered placement of `tree` on a page, in page units. */
export function solveLayout(
  tree: LayoutNode,
  ratios: number[],
  page = PAGE_WIDTH,
  gap = DEFAULT_GAP
): Rect[] {
  const shape = solveShape(tree, ratios, gap)
  const height = Math.min(BOX_HEIGHT, (page - MARGIN * 2 - shape.b) / shape.a)
  const width = shape.a * height + shape.b
  const out: Rect[] = []
  place(shape, (page - width) / 2, (PAGE_HEIGHT - height) / 2, width, height, gap, out)
  return out
}

/** Prefers arrangements that use more of the page with evenly sized photos. */
function score(rects: Rect[]): number {
  if (rects.some((r) => r.width <= 0 || r.height <= 0)) return -1
  const areas = rects.map((r) => r.width * r.height)
  const total = areas.reduce((sum, a) => sum + a, 0)
  return total * (0.5 + (0.5 * Math.min(...areas)) / Math.max(...areas))
}

/**
 * The chosen arrangement, or the best fitting one when set to 'auto'. 'auto'
 * ignores the page's spacing, so photos don't jump around while it is adjusted.
 */
export function pickArrangement(
  layout: string,
  ratios: number[],
  page = PAGE_WIDTH
): Arrangement | undefined {
  const options = getArrangements(ratios.length)
  const chosen = options.find((o) => o.id === layout)
  if (chosen) return chosen

  let best = options[0]
  let bestScore = -Infinity
  for (const option of options) {
    if (option.id === BLEED) continue
    const s = score(solveLayout(option.tree, ratios, page))
    if (s > bestScore) {
      best = option
      bestScore = s
    }
  }
  return best
}

/**
 * Ratios that make `tree` cover the whole page area, keeping the photos'
 * relative sizes. Used by "Fill page".
 */
export function fillRatios(
  tree: LayoutNode,
  ratios: number[],
  page = PAGE_WIDTH,
  gap = DEFAULT_GAP
): number[] {
  const boxWidth = page - MARGIN * 2
  const out = [...ratios]

  const allocate = (shape: Shape, width: number, height: number, naturalW: number, naturalH: number) => {
    const { node, children } = shape
    if (typeof node === 'number') {
      out[node] = width / height
      return
    }
    const isRow = node.dir === 'row'
    const natural = children.map((c) => (isRow ? c.a * naturalH + c.b : (naturalW - c.b) / c.a))
    const sum = natural.reduce((s, v) => s + v, 0)
    const available = (isRow ? width : height) - gap * (children.length - 1)
    children.forEach((child, i) => {
      const size = natural[i]!
      const share = (available * size) / sum
      if (isRow) allocate(child, share, height, size, naturalH)
      else allocate(child, width, share, naturalW, size)
    })
  }

  const shape = solveShape(tree, ratios, gap)
  const h = Math.min(BOX_HEIGHT, (boxWidth - shape.b) / shape.a)
  allocate(shape, boxWidth, BOX_HEIGHT, shape.a * h + shape.b, h)
  return out
}

export function parseRatio(ratio: string): number | null {
  const [w, h] = ratio.split(':').map(Number)
  return w && h && w > 0 && h > 0 ? w / h : null
}

/** The shape a photo should be shown in. */
export function photoRatio(crop: CropSettings, asset?: Pick<ImageAsset, 'width' | 'height'>): number {
  const natural = asset && asset.height ? asset.width / asset.height : 1
  return parseRatio(crop.aspectRatio) ?? natural
}

export function layoutPage(page: Page, images: Record<string, ImageAsset>) {
  const ratios = page.images.map((p) => photoRatio(p.crop, images[p.imageId]))
  const width = pageWidth(page)
  const arrangement = pickArrangement(page.layout, ratios, width)
  const rects =
    arrangement?.id === BLEED
      ? [{ x: 0, y: 0, width, height: PAGE_HEIGHT }]
      : arrangement
        ? solveLayout(arrangement.tree, ratios, width, page.gap)
        : []
  return {
    arrangement,
    ratios,
    // As percentages of the page, ready for CSS.
    items: page.images.map((placement, i) => {
      const r = rects[i]!
      return {
        placement,
        left: (r.x / width) * 100,
        top: (r.y / PAGE_HEIGHT) * 100,
        width: (r.width / width) * 100,
        height: (r.height / PAGE_HEIGHT) * 100,
      }
    }),
  }
}

/** The title page is shaped like a screen. */
const COVER_RATIO = 16 / 10

export function spreadRatio(spread: Spread): number {
  if (spread.type === 'cover') return COVER_RATIO
  return spread.pages.reduce((sum, page) => sum + pageWidth(page), 0) / PAGE_HEIGHT
}

export function parsePosition(position: string): { x: number; y: number } {
  const [x, y] = position.split(' ').map((v) => parseFloat(v))
  return { x: Number.isFinite(x) ? x! : 50, y: Number.isFinite(y) ? y! : 50 }
}

/**
 * CSS for an image filling its box. Using the same point for object-position
 * and transform-origin keeps every part of the photo reachable when zoomed.
 */
export function cropStyle(crop: CropSettings) {
  const { x, y } = parsePosition(crop.position)
  const point = `${x}% ${y}%`
  return {
    objectPosition: point,
    transformOrigin: point,
    transform: crop.zoom !== 1 ? `scale(${crop.zoom})` : undefined,
  }
}
