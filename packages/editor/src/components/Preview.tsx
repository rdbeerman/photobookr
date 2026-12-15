import { useEffect, useCallback, useRef, useState } from 'react'
import { Swiper, SwiperSlide } from 'swiper/react'
import { Keyboard } from 'swiper/modules'
import type { Swiper as SwiperType } from 'swiper'
import 'swiper/css'
import { useProjectStore } from '@/store'
import { spreadRatio } from '@/lib/layout'
import { hasCustomColors } from '@/lib/bookTheme'
import { useImageUrls } from '@/lib/useImageUrls'
import { storage } from '@/lib/storage'
import { mountMusicPlayer } from '@/lib/musicPlayer'
import { mountWheelPager } from '@/lib/wheelPager'
import { SpreadView } from './SpreadView'
import { TitlePage } from './TitlePage'

// Constants for lightbox animations
const LB_EASE = 'cubic-bezier(.22, .8, .28, 1)'
const LB_OPEN_MS = 420
const LB_CLOSE_MS = 340
const TAP_TOLERANCE = 12

type LightboxPhase = 'closed' | 'opening' | 'open' | 'closing'

interface Rect {
  left: number
  top: number
  width: number
  height: number
}

/** Page turn duration, ms */
const SPEED = 600

export function Preview() {
  const project = useProjectStore((s) => s.project)
  const imageUrls = useImageUrls(
    project?.spreads.flatMap((s) => s.pages.flatMap((p) => p.images.map((i) => i.imageId))) ?? []
  )
  const setViewMode = useProjectStore((s) => s.setViewMode)

  const [currentIndex, setCurrentIndex] = useState(0)
  const musicRef = useMusic(project?.music?.id)
  const swiperRef = useRef<SwiperType | null>(null)

  // Lightbox state
  const [lbPhase, setLbPhase] = useState<LightboxPhase>('closed')
  const [lbSource, setLbSource] = useState<HTMLImageElement | null>(null)
  const [lbFinal, setLbFinal] = useState<Rect | null>(null)
  const [lbImageSrc, setLbImageSrc] = useState<string>('')
  const [lbIsCropped, setLbIsCropped] = useState(false)
  const [lbCropStyles, setLbCropStyles] = useState<React.CSSProperties>({})

  // Lightbox interaction state
  const [zoomScale, setZoomScale] = useState(1)
  const [zoomPanX, setZoomPanX] = useState(0)
  const [zoomPanY, setZoomPanY] = useState(0)
  const [backdropOpacity, setBackdropOpacity] = useState(1)
  const [frameTransform, setFrameTransform] = useState('')
  const [frameTransition, setFrameTransition] = useState('')

  // Touch/drag state refs
  const draggingRef = useRef(false)
  const dragXRef = useRef(0)
  const dragYRef = useRef(0)
  const lastXRef = useRef(0)
  const lastYRef = useRef(0)
  const lastTRef = useRef(0)
  const speedRef = useRef(0)
  const pinchingRef = useRef(false)
  const pinchStartDistRef = useRef(0)
  const pinchStartScaleRef = useRef(1)
  const pinchCenterXRef = useRef(0)
  const pinchCenterYRef = useRef(0)
  const lastTapTimeRef = useRef(0)
  const ignoreClickRef = useRef(false)
  const pressXRef = useRef<number | null>(null)
  const pressYRef = useRef<number | null>(null)

  const lightboxRef = useRef<HTMLDivElement>(null)
  const frameRef = useRef<HTMLElement>(null)
  const lbImgRef = useRef<HTMLImageElement>(null)

  const reducedMotion = typeof window !== 'undefined'
    ? window.matchMedia('(prefers-reduced-motion: reduce)').matches
    : false

  // Wheel and touchpad page turns (see lib/wheelPager.ts)
  const lbPhaseRef = useRef(lbPhase)
  lbPhaseRef.current = lbPhase
  const [swiperEl, setSwiperEl] = useState<HTMLElement | null>(null)
  useEffect(() => {
    if (!swiperEl) return
    return mountWheelPager(swiperEl, (direction) => {
      const swiper = swiperRef.current
      if (!swiper || lbPhaseRef.current !== 'closed') return false
      const from = swiper.activeIndex
      if (direction > 0) swiper.slideNext()
      else swiper.slidePrev()
      return swiper.activeIndex !== from
    }, SPEED)
  }, [swiperEl])

  // Lightbox helpers
  const safeInsets = useCallback(() => {
    if (typeof window === 'undefined') return { top: 0, right: 0, bottom: 0, left: 0 }
    const probe = document.createElement('div')
    probe.style.cssText = 'position:fixed;top:0;left:0;width:0;height:0;visibility:hidden;'
      + 'padding-top:env(safe-area-inset-top);padding-right:env(safe-area-inset-right);'
      + 'padding-bottom:env(safe-area-inset-bottom);padding-left:env(safe-area-inset-left);'
    document.head.appendChild(probe)
    const cs = getComputedStyle(probe)
    const result = {
      top: parseFloat(cs.paddingTop) || 0,
      right: parseFloat(cs.paddingRight) || 0,
      bottom: parseFloat(cs.paddingBottom) || 0,
      left: parseFloat(cs.paddingLeft) || 0
    }
    probe.remove()
    return result
  }, [])

  const targetRect = useCallback((ratio: number): Rect => {
    const safe = safeInsets()
    const pad = Math.round(Math.min(window.innerWidth, window.innerHeight) * 0.05)
    const availW = window.innerWidth - pad * 2 - safe.left - safe.right
    const availH = window.innerHeight - pad * 2 - safe.top - safe.bottom
    let width = Math.min(availW, availH * ratio)
    let height = width / ratio
    if (height > availH) {
      height = availH
      width = height * ratio
    }
    return {
      left: safe.left + pad + (availW - width) / 2,
      top: safe.top + pad + (availH - height) / 2,
      width,
      height
    }
  }, [safeInsets])

  const sourceRect = useCallback((img: HTMLImageElement): Rect => {
    const r = img.getBoundingClientRect()
    let left = r.left, top = r.top, right = r.right, bottom = r.bottom
    const clip = img.closest('.crop-wrapper')
    if (clip) {
      const c = clip.getBoundingClientRect()
      left = Math.max(left, c.left)
      top = Math.max(top, c.top)
      right = Math.min(right, c.right)
      bottom = Math.min(bottom, c.bottom)
    }
    return { left, top, width: right - left, height: bottom - top }
  }, [])

  const flipTransform = useCallback((rect: Rect, final: Rect): string => {
    const sx = rect.width / final.width
    const sy = rect.height / final.height
    const dx = rect.left - final.left
    const dy = rect.top - final.top
    return `translate(${dx}px, ${dy}px) scale(${sx}, ${sy})`
  }, [])

  /** Where and how the lightbox shows a photo of the book. */
  const lightboxView = useCallback((img: HTMLImageElement) => {
    const cropWrapper = img.closest('.crop-wrapper')
    let ratio: number
    let isCropped = false
    let cropStyles: React.CSSProperties = {}

    if (cropWrapper) {
      const wrapperRect = cropWrapper.getBoundingClientRect()
      ratio = wrapperRect.width / Math.max(1, wrapperRect.height)
      isCropped = true
      const cs = getComputedStyle(img)
      cropStyles = {
        objectPosition: cs.objectPosition || 'center',
        transformOrigin: img.style.transformOrigin || 'center',
        transform: cs.transform !== 'none' ? cs.transform : undefined
      }
    } else {
      ratio = img.naturalWidth && img.naturalHeight
        ? img.naturalWidth / img.naturalHeight
        : (img.clientWidth / Math.max(1, img.clientHeight)) || 1
    }
    return { final: targetRect(ratio), isCropped, cropStyles }
  }, [targetRect])

  const openLightbox = useCallback((img: HTMLImageElement) => {
    const { final, isCropped, cropStyles } = lightboxView(img)
    const from = sourceRect(img)

    setLbSource(img)
    setLbFinal(final)
    setLbImageSrc(img.currentSrc || img.src)
    setLbIsCropped(isCropped)
    setLbCropStyles(cropStyles)
    setBackdropOpacity(1)
    setZoomScale(1)
    setZoomPanX(0)
    setZoomPanY(0)

    setLbPhase('opening')

    if (reducedMotion || from.width < 4 || from.height < 4) {
      setFrameTransform('translate(0px, 0px) scale(1, 1)')
      setFrameTransition('')
      setTimeout(() => setLbPhase('open'), 50)
    } else {
      setFrameTransform(flipTransform(from, final))
      setFrameTransition('')
      requestAnimationFrame(() => {
        requestAnimationFrame(() => {
          setFrameTransition(`transform ${LB_OPEN_MS}ms ${LB_EASE}`)
          setFrameTransform('translate(0px, 0px) scale(1, 1)')
          setTimeout(() => {
            setLbPhase((phase) => (phase === 'opening' ? 'open' : phase))
          }, LB_OPEN_MS)
        })
      })
    }

    // Disable swiper keyboard while lightbox is open
    if (swiperRef.current?.keyboard) {
      swiperRef.current.keyboard.disable()
    }
  }, [lightboxView, sourceRect, flipTransform, reducedMotion])

  const closeLightbox = useCallback(() => {
    if (lbPhase === 'closed' || lbPhase === 'closing') return
    setLbPhase('closing')

    let to: Rect | null = lbSource && document.body.contains(lbSource) ? sourceRect(lbSource) : null
    if (!to || to.width < 4 || to.height < 4 ||
        to.left + to.width < 0 || to.top + to.height < 0 ||
        to.left > window.innerWidth || to.top > window.innerHeight) {
      if (lbFinal) {
        const w = lbFinal.width * 0.4
        const h = lbFinal.height * 0.4
        to = {
          left: lbFinal.left + (lbFinal.width - w) / 2,
          top: lbFinal.top + (lbFinal.height - h) / 2,
          width: w,
          height: h
        }
      }
    }

    const ms = reducedMotion ? 0 : LB_CLOSE_MS
    setBackdropOpacity(0)

    if (to && lbFinal) {
      setFrameTransition(`transform ${ms}ms ${LB_EASE}`)
      setFrameTransform(flipTransform(to, lbFinal))
    }

    setTimeout(() => {
      setLbPhase('closed')
      setFrameTransform('')
      setFrameTransition('')
      setLbSource(null)
      setLbImageSrc('')
      setZoomScale(1)
      setZoomPanX(0)
      setZoomPanY(0)

      // Re-enable swiper keyboard
      if (swiperRef.current?.keyboard) {
        swiperRef.current.keyboard.enable()
      }
    }, ms + 50)
  }, [lbPhase, lbSource, lbFinal, sourceRect, flipTransform, reducedMotion])

  /** Shows the previous (-1) or next (+1) photo of the book in the open lightbox. */
  const stepLightbox = useCallback((direction: -1 | 1) => {
    if (lbPhase !== 'open' && lbPhase !== 'opening') return
    const swiper = swiperRef.current
    if (!swiper || !lbSource) return
    const photos = Array.from(swiper.el.querySelectorAll<HTMLImageElement>('.crop-wrapper img'))
    const index = photos.indexOf(lbSource)
    const next = index < 0 ? undefined : photos[index + direction]
    if (!next) return

    // Turn the book behind to the photo's page, so closing returns to it
    const slide = next.closest('.swiper-slide')
    const slideIndex = slide ? swiper.slides.indexOf(slide as HTMLElement) : -1
    if (slideIndex >= 0 && slideIndex !== swiper.activeIndex) swiper.slideTo(slideIndex, 0)

    const { final, isCropped, cropStyles } = lightboxView(next)
    setLbSource(next)
    setLbFinal(final)
    setLbImageSrc(next.currentSrc || next.src)
    setLbIsCropped(isCropped)
    setLbCropStyles(cropStyles)
    setBackdropOpacity(1)
    setZoomScale(1)
    setZoomPanX(0)
    setZoomPanY(0)
    setFrameTransition('')
    setFrameTransform('translate(0px, 0px) scale(1, 1)')
    setLbPhase('open')
  }, [lbPhase, lbSource, lightboxView])

  // Keyboard navigation
  const handleKeyDown = useCallback(
    (e: KeyboardEvent) => {
      if (!project) return

      // Lightbox keyboard handling
      if (lbPhase !== 'closed') {
        if (e.key === 'Escape' || e.key === 'ArrowUp') {
          e.preventDefault()
          closeLightbox()
        } else if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
          e.preventDefault()
          stepLightbox(e.key === 'ArrowLeft' ? -1 : 1)
        } else if (['ArrowDown', ' ', 'Home', 'End'].includes(e.key)) {
          e.preventDefault()
        }
        return
      }

      // Arrow keys are handled by Swiper's keyboard module
      if (e.key === 'Escape') {
        setViewMode('edit')
      } else if (e.key === ' ') {
        e.preventDefault()
        swiperRef.current?.slideNext()
      }
    },
    [project, setViewMode, lbPhase, closeLightbox, stepLightbox]
  )

  useEffect(() => {
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [handleKeyDown])

  // Lightbox touch handlers
  const handleTouchStart = useCallback((e: React.TouchEvent) => {
    if (lbPhase === 'closed') return

    if (e.touches.length === 2) {
      const touch0 = e.touches[0]
      const touch1 = e.touches[1]
      if (!touch0 || !touch1) return
      pinchingRef.current = true
      draggingRef.current = false
      const dx = touch0.clientX - touch1.clientX
      const dy = touch0.clientY - touch1.clientY
      pinchStartDistRef.current = Math.hypot(dx, dy)
      pinchStartScaleRef.current = zoomScale
      pinchCenterXRef.current = (touch0.clientX + touch1.clientX) / 2
      pinchCenterYRef.current = (touch0.clientY + touch1.clientY) / 2
    } else if (e.touches.length === 1 && !pinchingRef.current) {
      draggingRef.current = true
      dragXRef.current = 0
      dragYRef.current = 0
      speedRef.current = 0
      const t = e.touches[0]
      if (!t) return
      lastXRef.current = t.clientX
      lastYRef.current = t.clientY
      lastTRef.current = e.timeStamp
    }
  }, [lbPhase, zoomScale])

  const handleTouchMove = useCallback((e: React.TouchEvent) => {
    if (lbPhase === 'closed') return

    if (pinchingRef.current && e.touches.length === 2) {
      const touch0 = e.touches[0]
      const touch1 = e.touches[1]
      if (!touch0 || !touch1) return
      e.preventDefault()
      const dx = touch0.clientX - touch1.clientX
      const dy = touch0.clientY - touch1.clientY
      const dist = Math.hypot(dx, dy)
      const newScale = Math.max(1, Math.min(4, pinchStartScaleRef.current * (dist / pinchStartDistRef.current)))

      const centerX = (touch0.clientX + touch1.clientX) / 2
      const centerY = (touch0.clientY + touch1.clientY) / 2
      const panDx = centerX - pinchCenterXRef.current
      const panDy = centerY - pinchCenterYRef.current
      pinchCenterXRef.current = centerX
      pinchCenterYRef.current = centerY

      if (zoomScale > 1) {
        setZoomPanX(x => x + panDx)
        setZoomPanY(y => y + panDy)
      }
      setZoomScale(newScale)
      ignoreClickRef.current = true
    } else if (draggingRef.current && e.touches.length === 1) {
      const t = e.touches[0]
      if (!t) return
      const dx = t.clientX - lastXRef.current
      const dy = t.clientY - lastYRef.current
      const dt = Math.max(1, e.timeStamp - lastTRef.current)
      speedRef.current = Math.hypot(dx, dy) / dt
      lastXRef.current = t.clientX
      lastYRef.current = t.clientY
      lastTRef.current = e.timeStamp

      if (zoomScale > 1) {
        e.preventDefault()
        setZoomPanX(x => {
          const newX = x + dx
          const maxPan = lbFinal ? (lbFinal.width * (zoomScale - 1)) / 2 : 0
          return Math.max(-maxPan, Math.min(maxPan, newX))
        })
        setZoomPanY(y => {
          const newY = y + dy
          const maxPan = lbFinal ? (lbFinal.height * (zoomScale - 1)) / 2 : 0
          return Math.max(-maxPan, Math.min(maxPan, newY))
        })
        ignoreClickRef.current = true
      } else {
        dragXRef.current += dx
        dragYRef.current += dy
        const far = Math.hypot(dragXRef.current, dragYRef.current)
        if (far > TAP_TOLERANCE) {
          e.preventDefault()
          ignoreClickRef.current = true
          if (lbPhase === 'open' || lbPhase === 'opening') {
            setFrameTransition('')
            setFrameTransform(`translate(${dragXRef.current}px, ${dragYRef.current}px) scale(1, 1)`)
            setBackdropOpacity(Math.max(0.35, 1 - far / 900))
          }
        }
      }
    }
  }, [lbPhase, zoomScale, lbFinal])

  const handleTouchEnd = useCallback((e: React.TouchEvent) => {
    // Double-tap to zoom
    if (e.touches.length === 0 && !pinchingRef.current && !ignoreClickRef.current) {
      const now = Date.now()
      if (now - lastTapTimeRef.current < 300) {
        if (zoomScale > 1) {
          setZoomScale(1)
          setZoomPanX(0)
          setZoomPanY(0)
        } else {
          setZoomScale(2)
        }
        ignoreClickRef.current = true
      }
      lastTapTimeRef.current = now
    }

    if (pinchingRef.current) {
      pinchingRef.current = false
      if (zoomScale < 1.1) {
        setZoomScale(1)
        setZoomPanX(0)
        setZoomPanY(0)
      }
      return
    }

    if (!draggingRef.current) return
    draggingRef.current = false

    if (lbPhase === 'closed') return

    if (zoomScale > 1) return

    const far = Math.hypot(dragXRef.current, dragYRef.current)
    if (far > 70 || speedRef.current > 0.6) {
      closeLightbox()
    } else if (dragXRef.current || dragYRef.current) {
      setFrameTransition(`transform 300ms ${LB_EASE}`)
      setFrameTransform('translate(0px, 0px) scale(1, 1)')
      setBackdropOpacity(1)
    }
  }, [zoomScale, lbPhase, closeLightbox])

  // Wheel zoom for desktop
  const handleWheel = useCallback((e: React.WheelEvent) => {
    if (lbPhase !== 'open') return
    e.preventDefault()

    const zoomFactor = e.deltaY > 0 ? 0.9 : 1.1
    const newScale = Math.max(1, Math.min(4, zoomScale * zoomFactor))

    if (newScale !== zoomScale && lbFinal && frameRef.current) {
      const frameRect = frameRef.current.getBoundingClientRect()
      const cursorX = e.clientX - frameRect.left - frameRect.width / 2
      const cursorY = e.clientY - frameRect.top - frameRect.height / 2

      const scaleDiff = newScale / zoomScale
      setZoomPanX(x => cursorX - (cursorX - x) * scaleDiff)
      setZoomPanY(y => cursorY - (cursorY - y) * scaleDiff)
      setZoomScale(newScale)
    }
  }, [lbPhase, zoomScale, lbFinal])

  // Mouse drag for desktop zoom pan
  const [mouseDragging, setMouseDragging] = useState(false)
  const mouseLastXRef = useRef(0)
  const mouseLastYRef = useRef(0)

  const handleMouseDown = useCallback((e: React.MouseEvent) => {
    if (lbPhase !== 'open' || zoomScale <= 1) return
    setMouseDragging(true)
    mouseLastXRef.current = e.clientX
    mouseLastYRef.current = e.clientY
    e.preventDefault()
  }, [lbPhase, zoomScale])

  useEffect(() => {
    if (!mouseDragging) return

    const handleMouseMove = (e: MouseEvent) => {
      const dx = e.clientX - mouseLastXRef.current
      const dy = e.clientY - mouseLastYRef.current
      mouseLastXRef.current = e.clientX
      mouseLastYRef.current = e.clientY

      setZoomPanX(x => {
        const newX = x + dx
        const maxPan = lbFinal ? (lbFinal.width * (zoomScale - 1)) / 2 : 0
        return Math.max(-maxPan, Math.min(maxPan, newX))
      })
      setZoomPanY(y => {
        const newY = y + dy
        const maxPan = lbFinal ? (lbFinal.height * (zoomScale - 1)) / 2 : 0
        return Math.max(-maxPan, Math.min(maxPan, newY))
      })
      ignoreClickRef.current = true
    }

    const handleMouseUp = () => {
      setMouseDragging(false)
    }

    document.addEventListener('mousemove', handleMouseMove)
    document.addEventListener('mouseup', handleMouseUp)
    return () => {
      document.removeEventListener('mousemove', handleMouseMove)
      document.removeEventListener('mouseup', handleMouseUp)
    }
  }, [mouseDragging, zoomScale, lbFinal])

  const handleLightboxClick = useCallback((e: React.MouseEvent) => {
    if (ignoreClickRef.current) {
      ignoreClickRef.current = false
      return
    }
    if (pressXRef.current !== null) {
      const moved = Math.hypot(e.clientX - pressXRef.current, e.clientY - pressYRef.current!) > TAP_TOLERANCE
      pressXRef.current = null
      pressYRef.current = null
      if (moved) return
    }
    closeLightbox()
  }, [closeLightbox])

  const handleImageClick = useCallback((e: React.MouseEvent<HTMLImageElement>) => {
    if (lbPhase !== 'closed') return
    e.stopPropagation()
    openLightbox(e.currentTarget)
  }, [lbPhase, openLightbox])

  if (!project) return null

  const hasPhotos = (s: (typeof project.spreads)[number]) => s.pages.some((p) => p.images.length > 0)
  const cover = project.spreads.find((s) => s.type === 'cover')
  const photoSpreads = project.spreads.filter((s) => s.type !== 'cover' && hasPhotos(s))

  const custom = hasCustomColors(project.theme)

  return (
    <div
      className={`fixed inset-0 z-50 flex flex-col bg-[var(--book-bg)] text-[color:var(--book-fg)] ${custom ? 'book-custom' : ''}`}
      style={{
        ...(custom && {
          '--book-bg': project.theme.background,
          '--book-fg': project.theme.foreground,
        }),
        fontFamily: project.theme.fontFamily,
      } as React.CSSProperties}
    >
      {/* Rotate prompt for mobile portrait */}
      <div className="rotate-prompt hidden fixed inset-0 bg-[var(--book-bg)] z-[1000] flex-col justify-center items-center text-center p-8 portrait:flex landscape:hidden">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" className="w-16 h-16 mb-8 animate-[rotate-hint_2s_ease-in-out_infinite]">
          <rect x="4" y="2" width="16" height="20" rx="2" />
          <line x1="12" y1="18" x2="12" y2="18.01" strokeWidth="2" strokeLinecap="round" />
        </svg>
        <p className="text-base text-[color:var(--book-secondary)] tracking-wide">Rotate your device to landscape</p>
      </div>

      {/* Swiper */}
      <Swiper
        modules={[Keyboard]}
        direction="vertical"
        keyboard={{ enabled: lbPhase === 'closed' }}
        speed={SPEED}
        className="w-full h-full"
        onSwiper={(swiper) => {
          swiperRef.current = swiper
          setSwiperEl(swiper.el)
        }}
        onSlideChange={(swiper) => setCurrentIndex(swiper.activeIndex)}
      >
        {/* Title page */}
        <SwiperSlide className="border-b border-[var(--book-line)]">
          <TitlePage
            fullScreen
            meta={project.meta}
            photo={cover && hasPhotos(cover) && (
              <SpreadView
                spread={cover}
                images={project.images}
                imageUrls={imageUrls}
                onPhotoClick={handleImageClick}
              />
            )}
          />
        </SwiperSlide>

        {/* Photo spreads */}
        {photoSpreads.map((spread) => (
          <SwiperSlide
            key={spread.id}
            className="!flex justify-center items-center overflow-hidden"
            style={{ containerType: 'size' }}
          >
            <div
              style={{
                width: `min(98cqw, 96cqh * ${spreadRatio(spread)})`,
                aspectRatio: spreadRatio(spread),
              }}
            >
              <SpreadView
                spread={spread}
                images={project.images}
                imageUrls={imageUrls}
                onPhotoClick={handleImageClick}
              />
            </div>
          </SwiperSlide>
        ))}

        {/* Footer slide */}
        {project.meta.endPage !== false && (
          <SwiperSlide className="flex justify-center items-center border-t border-[var(--book-line)] text-[color:var(--book-faint)] text-xs tracking-[0.2em]">
            <span>End</span>
          </SwiperSlide>
        )}
      </Swiper>

      {/* Escape hint */}
      <div
        className="fixed top-4 left-4 text-xs text-[color:var(--book-faint)] tracking-[0.1em] z-50 pointer-events-none transition-opacity duration-200"
        style={{ opacity: lbPhase !== 'closed' ? 0 : 1 }}
      >
        Press Esc to exit
      </div>

      {/* Page number */}
      <div className="fixed bottom-8 right-8 text-xs text-[color:var(--book-faint)] tracking-[0.1em] z-50 pointer-events-none transition-opacity duration-200"
        style={{ opacity: lbPhase !== 'closed' ? 0 : 1 }}
      >
        {currentIndex > 0 && currentIndex <= photoSpreads.length && (
          `${currentIndex} / ${photoSpreads.length}`
        )}
      </div>

      {/* Background music and its volume control */}
      <div ref={musicRef} className={lbPhase !== 'closed' ? 'lightbox-open' : undefined} />

      {/* Lightbox */}
      <div
        ref={lightboxRef}
        className={`fixed inset-0 z-[2000] ${lbPhase !== 'closed' ? 'pointer-events-auto' : 'pointer-events-none'} ${zoomScale > 1 ? 'cursor-grab' : 'cursor-zoom-out'} ${mouseDragging ? 'cursor-grabbing' : ''}`}
        style={{ touchAction: lbPhase !== 'closed' ? 'none' : undefined }}
        onClick={handleLightboxClick}
        onTouchStart={handleTouchStart}
        onTouchMove={handleTouchMove}
        onTouchEnd={handleTouchEnd}
        onWheel={handleWheel}
        onMouseDown={handleMouseDown}
        role="dialog"
        aria-modal="true"
        aria-label="Photo"
        aria-hidden={lbPhase === 'closed'}
        tabIndex={-1}
      >
        {/* Backdrop */}
        <div
          className="absolute inset-0 transition-opacity duration-[340ms]"
          style={{
            background: 'var(--book-veil)',
            backdropFilter: 'blur(18px) saturate(1.05)',
            WebkitBackdropFilter: 'blur(18px) saturate(1.05)',
            opacity: lbPhase !== 'closed' ? backdropOpacity : 0,
          }}
        />

        {/* Frame */}
        <figure
          ref={frameRef}
          className={`absolute overflow-hidden bg-[var(--book-bg)] [box-shadow:var(--book-shadow)] origin-top-left ${lbPhase !== 'closed' ? 'visible' : 'invisible'}`}
          style={{
            left: lbFinal?.left ?? 0,
            top: lbFinal?.top ?? 0,
            width: lbFinal?.width ?? 0,
            height: lbFinal?.height ?? 0,
            transform: frameTransform,
            transition: frameTransition,
            willChange: 'transform',
          }}
        >
          <img
            ref={lbImgRef}
            src={lbImageSrc}
            alt=""
            draggable={false}
            className="block w-full h-full"
            style={{
              objectFit: lbIsCropped ? 'cover' : 'contain',
              objectPosition: lbCropStyles.objectPosition,
              transform: zoomScale > 1 || zoomPanX !== 0 || zoomPanY !== 0
                ? `translate(${zoomPanX}px, ${zoomPanY}px) scale(${zoomScale})`
                : lbCropStyles.transform,
              transformOrigin: zoomScale > 1 ? 'center' : lbCropStyles.transformOrigin,
            }}
          />
        </figure>

        {/* Close button */}
        <button
          className={`absolute text-[color:var(--book-faint)] text-[0.6875rem] font-inherit tracking-[0.2em] uppercase select-none p-2 bg-transparent border-0 cursor-pointer hover:text-[color:var(--book-fg)] transition-opacity duration-200 ${lbPhase !== 'closed' ? 'opacity-100 pointer-events-auto delay-[160ms]' : 'opacity-0 pointer-events-none'}`}
          style={{
            top: 'calc(3vh + env(safe-area-inset-top, 0px))',
            right: 'calc(3vw + env(safe-area-inset-right, 0px))',
          }}
          onClick={(e) => { e.stopPropagation(); closeLightbox() }}
        >
          ✕ Close
        </button>

        {/* Hint */}
        <div
          className={`absolute left-1/2 -translate-x-1/2 text-[color:var(--book-faint)] text-[0.6875rem] font-inherit tracking-[0.2em] uppercase select-none whitespace-nowrap transition-opacity duration-200 ${lbPhase !== 'closed' ? 'opacity-100 delay-[160ms]' : 'opacity-0'}`}
          style={{
            bottom: 'calc(3vh + env(safe-area-inset-bottom, 0px))',
          }}
        >
          ← → to browse · Esc to close
        </div>
      </div>

      <style>{`
        @keyframes rotate-hint {
          0%, 100% { transform: rotate(0deg); }
          50% { transform: rotate(90deg); }
        }

        @media (max-width: 900px) and (orientation: portrait) {
          .rotate-prompt { display: flex !important; }
          .swiper, .page-number { display: none !important; }
        }
      `}</style>
    </div>
  )
}

/** Plays the book's music while the preview is open; returns the control's container. */
function useMusic(musicId: string | undefined) {
  const containerRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!musicId) return
    let cancelled = false
    let url: string | undefined
    let unmount: (() => void) | undefined

    storage
      .getMusicUrl(musicId)
      .then((musicUrl) => {
        url = musicUrl
        if (cancelled || !containerRef.current) {
          URL.revokeObjectURL(musicUrl)
          return
        }
        unmount = mountMusicPlayer(containerRef.current, musicUrl)
      })
      .catch((error) => console.error('Could not load the music:', error))

    return () => {
      cancelled = true
      unmount?.()
      if (url) URL.revokeObjectURL(url)
    }
  }, [musicId])

  return containerRef
}
