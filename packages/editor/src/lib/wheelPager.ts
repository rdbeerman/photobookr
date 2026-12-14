/**
 * Turns pages with a mouse wheel or touchpad, one page per scroll gesture.
 *
 * Swiper's own mousewheel handling turns a page on any single wheel event and
 * treats any reverse tick as a new command. High-resolution wheels (like the
 * MX Master's free spin) send tiny events when merely touched, and often a
 * small reverse tick as they come to rest, so the book turned on a touch and
 * sometimes jumped back the other way. Here:
 *
 * - Scrolling has to add up to THRESHOLD pixels in one direction before a
 *   page turns; a pause or a change of direction starts the count over.
 * - After a turn, the rest of that gesture is ignored: touchpad momentum or a
 *   coasting wheel, including any bounce back. A new gesture starts after a
 *   pause, or when the scrolling clearly speeds up again (a new push while
 *   momentum is still dying down).
 * - Sideways scrolling is left alone, and ctrl+wheel (zoom) too.
 *
 * Shared by the preview and the exported viewer. The viewer inlines this
 * function's source (see lib/viewer.ts), so it must stay self-contained: no
 * imports and no references to anything outside it except browser globals.
 *
 * `turn(direction)` should turn one page (1 = next, -1 = previous) and return
 * whether it did. `turnMs` is how long a turn animates. Returns a function
 * that removes the listener.
 */
export function mountWheelPager(
  target: HTMLElement,
  turn: (direction: 1 | -1) => boolean,
  turnMs: number
): () => void {
  // Pixels of scrolling needed to turn a page. One notch of a classic wheel
  // is about 100 (Chrome, Edge) or 3 lines = 120 (Firefox), so one notch
  // still turns a page; a light touch on a high-resolution wheel doesn't.
  const THRESHOLD = 60
  // Silence that ends a gesture
  const GESTURE_GAP_MS = 200
  // Scrolling slower than this, in one direction, doesn't add up to a turn
  const ADD_UP_MS = 800
  const LINE_PX = 40

  let sum = 0
  let lastTime = -Infinity
  let lastSize = 0
  let coasting = false
  let coastUntil = 0

  function onWheel(e: WheelEvent) {
    if (e.ctrlKey) return
    const scale = e.deltaMode === 1 ? LINE_PX : e.deltaMode === 2 ? window.innerHeight : 1
    const dy = e.deltaY * scale
    const dx = e.deltaX * scale
    if (Math.abs(dx) >= Math.abs(dy)) return
    if (e.cancelable) e.preventDefault()

    const now = performance.now()
    const gap = now - lastTime
    const size = Math.abs(dy)
    lastTime = now

    if (coasting) {
      const newPush = now >= coastUntil && (gap > GESTURE_GAP_MS || size > lastSize * 2 + 4)
      lastSize = size
      if (!newPush) return
      coasting = false
      sum = 0
    }
    lastSize = size

    if (gap > ADD_UP_MS || Math.sign(dy) !== Math.sign(sum)) sum = 0
    sum += dy
    if (Math.abs(sum) < THRESHOLD) return

    const direction = sum > 0 ? 1 : -1
    sum = 0
    if (turn(direction)) {
      coasting = true
      coastUntil = now + turnMs
    }
  }

  target.addEventListener('wheel', onWheel, { passive: false })
  return () => target.removeEventListener('wheel', onWheel)
}
