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
 *   pause, or when the scrolling speeds up again over several events (a new
 *   push while momentum is still dying down). Single events can't be trusted
 *   for that: Chrome merges two events into one now and then, so momentum
 *   has spikes of twice its speed or more.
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
  // Pixels of scrolling needed to turn a page. On a Mac one gentle wheel
  // tick is smoothed into ~66px and a deliberate scroll passes 150px within
  // ~170ms; a classic wheel notch elsewhere is 100-120px. So it takes a
  // deliberate scroll or two notches, never a single tick or a touch.
  const THRESHOLD = 150
  // Silence that ends a gesture
  const GESTURE_GAP_MS = 200
  // Scrolling slower than this, in one direction, doesn't add up to a turn
  const ADD_UP_MS = 800
  const LINE_PX = 40
  // Events compared when looking for a new push: the newest RISE_WINDOW
  // against the RISE_WINDOW before them. The newest ones count towards the
  // new push's turn.
  const RISE_WINDOW = 5

  let sum = 0
  let lastTime = -Infinity
  let coasting = false
  let recent: number[] = []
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
    lastTime = now

    if (coasting) {
      recent.push(dy)
      if (recent.length > 2 * RISE_WINDOW) recent.shift()
      if (now < coastUntil) return
      if (gap > GESTURE_GAP_MS) {
        sum = 0
      } else if (speedingUp()) {
        // Start the count with the push so far, in its direction
        const push = recent.slice(RISE_WINDOW, -1).filter((d) => Math.sign(d) === Math.sign(dy))
        sum = push.reduce((a, b) => a + b, 0)
      } else {
        return
      }
      coasting = false
    }

    if (gap > ADD_UP_MS || Math.sign(dy) !== Math.sign(sum)) sum = 0
    sum += dy
    if (Math.abs(sum) < THRESHOLD) return

    const direction = sum > 0 ? 1 : -1
    sum = 0
    if (turn(direction)) {
      coasting = true
      coastUntil = now + turnMs
      recent = []
    }
  }

  function speedingUp() {
    if (recent.length < 2 * RISE_WINDOW) return false
    const total = (from: number) =>
      recent.slice(from, from + RISE_WINDOW).reduce((a, b) => a + Math.abs(b), 0)
    return total(RISE_WINDOW) > 2 * total(0) + 10
  }

  target.addEventListener('wheel', onWheel, { passive: false })
  return () => target.removeEventListener('wheel', onWheel)
}
