import { useEffect, useCallback, useRef, useState } from 'react'
import { Swiper, SwiperSlide } from 'swiper/react'
import { Keyboard, Mousewheel } from 'swiper/modules'
import type { Swiper as SwiperType } from 'swiper'
import 'swiper/css'
import { useProjectStore } from '@/store'
import { storage } from '@/lib/storage'
import { parseAspectRatio } from '@/lib/utils'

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

export function Preview() {
  const project = useProjectStore((s) => s.project)
  const imageUrls = useProjectStore((s) => s.imageUrls)
  const setImageUrl = useProjectStore((s) => s.setImageUrl)
  const setViewMode = useProjectStore((s) => s.setViewMode)

  const [currentIndex, setCurrentIndex] = useState(0)
  const swiperRef = useRef<SwiperType | null>(null)

  // Lightbox state
  const [lbPhase, setLbPhase] = useState<LightboxPhase>('closed')
  const [lbSource, setLbSource] = useState<HTMLImageElement | null>(null)
  const [lbFinal, setLbFinal] = useState<Rect | null>(null)
  const [lbImageSrc, setLbImageSrc] = useState<string>('')
  const [lbIsCropped, setLbIsCropped] = useState(false)
  const [lbCropStyles, setLbCropStyles] = useState<{ objectPosition?: string; transform?: string }>({})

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

  // Load all images
  useEffect(() => {
    if (!project) return

    for (const spread of project.spreads) {
      for (const page of spread.pages) {
        for (const placement of page.images) {
          if (!imageUrls[placement.imageId]) {
            storage.getImageUrl(placement.imageId, 'optimized').then((url) => {
              setImageUrl(placement.imageId, url)
            }).catch(() => {})
          }
        }
      }
    }
  }, [project, imageUrls, setImageUrl])

  // Keyboard navigation
  const handleKeyDown = useCallback(
    (e: KeyboardEvent) => {
      if (!project) return

      // Lightbox keyboard handling
      if (lbPhase !== 'closed') {
        if (e.key === 'Escape' || e.key === 'ArrowUp') {
          e.preventDefault()
          closeLightbox()
        } else if (['ArrowDown', 'ArrowLeft', 'ArrowRight', ' ', 'Home', 'End'].includes(e.key)) {
          e.preventDefault()
        }
        return
      }

      if (e.key === 'Escape') {
        setViewMode('edit')
      } else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') {
        swiperRef.current?.slidePrev()
      } else if (e.key === 'ArrowRight' || e.key === 'ArrowDown' || e.key === ' ') {
        swiperRef.current?.slideNext()
      }
    },
    [project, setViewMode, lbPhase]
  )

  useEffect(() => {
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [handleKeyDown])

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

  const openLightbox = useCallback((img: HTMLImageElement) => {
    const cropWrapper = img.closest('.crop-wrapper')
    let ratio: number
    let isCropped = false
    let cropStyles: { objectPosition?: string; transform?: string } = {}

    if (cropWrapper) {
      const wrapperRect = cropWrapper.getBoundingClientRect()
      ratio = wrapperRect.width / Math.max(1, wrapperRect.height)
      isCropped = true
      const cs = getComputedStyle(img)
      cropStyles = {
        objectPosition: cs.objectPosition || 'center',
        transform: cs.transform !== 'none' ? cs.transform : undefined
      }
    } else {
      ratio = img.naturalWidth && img.naturalHeight
        ? img.naturalWidth / img.naturalHeight
        : (img.clientWidth / Math.max(1, img.clientHeight)) || 1
    }

    const final = targetRect(ratio)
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
            if (lbPhase === 'opening') setLbPhase('open')
          }, LB_OPEN_MS)
        })
      })
    }

    // Disable swiper keyboard while lightbox is open
    if (swiperRef.current?.keyboard) {
      swiperRef.current.keyboard.disable()
    }
  }, [targetRect, sourceRect, flipTransform, reducedMotion, lbPhase])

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

  // Get total photo spreads (excluding cover)
  const photoSpreads = project.spreads.filter(s => s.type !== 'cover')
  const totalSlides = photoSpreads.length + 2 // header + footer

  return (
    <div
      className="fixed inset-0 z-50 flex flex-col"
      style={{
        backgroundColor: project.theme.background,
        color: project.theme.foreground,
        fontFamily: project.theme.fontFamily,
      }}
    >
      {/* Rotate prompt for mobile portrait */}
      <div className="rotate-prompt hidden fixed inset-0 bg-white z-[1000] flex-col justify-center items-center text-center p-8 portrait:flex landscape:hidden">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" className="w-16 h-16 mb-8 animate-[rotate-hint_2s_ease-in-out_infinite]">
          <rect x="4" y="2" width="16" height="20" rx="2" />
          <line x1="12" y1="18" x2="12" y2="18.01" strokeWidth="2" strokeLinecap="round" />
        </svg>
        <p className="text-base text-gray-600 tracking-wide">Rotate your device to landscape</p>
      </div>

      {/* Swiper */}
      <Swiper
        modules={[Keyboard, Mousewheel]}
        direction="vertical"
        mousewheel
        keyboard={{ enabled: lbPhase === 'closed' }}
        speed={600}
        className="w-full h-full"
        onSwiper={(swiper) => { swiperRef.current = swiper }}
        onSlideChange={(swiper) => setCurrentIndex(swiper.activeIndex)}
      >
        {/* Header slide */}
        <SwiperSlide className="flex flex-col justify-center items-center p-[5vh_4vw] border-b border-gray-200">
          <h1
            className="text-6xl tracking-[0.5em] ml-[0.5em] uppercase"
            style={{ fontWeight: project.theme.fontWeight }}
          >
            {project.meta.title}
          </h1>
          {project.meta.subtitle && (
            <p className="text-sm font-light tracking-[0.15em] text-gray-600 mt-6">
              {project.meta.subtitle}
            </p>
          )}
          {project.meta.authors && (
            <p className="text-sm font-light tracking-[0.15em] text-gray-600 mt-3">
              {project.meta.authors}
            </p>
          )}
          <div className="absolute bottom-12 text-xs tracking-[0.2em] text-gray-400 uppercase">
            Scroll to explore
          </div>
        </SwiperSlide>

        {/* Photo spreads */}
        {photoSpreads.map((spread) => {
          // Collect all images from the spread
          const allImages: Array<{
            imageId: string
            left: number
            top: number
            width: number
            height: number
            crop: string
            cropPosition: string
            cropZoom: number
          }> = []

          spread.pages.forEach(page => {
            page.images.forEach(placement => {
              const asset = project.images[placement.imageId]
              allImages.push({
                imageId: placement.imageId,
                left: placement.position.left,
                top: placement.position.top,
                width: asset?.width || placement.position.width,
                height: asset?.height || placement.position.height,
                crop: placement.crop.aspectRatio,
                cropPosition: placement.crop.position,
                cropZoom: placement.crop.zoom
              })
            })
          })

          if (allImages.length === 0) return null

          // Sort by left position and group into columns
          allImages.sort((a, b) => a.left - b.left)

          const columns: typeof allImages[] = []
          allImages.forEach(img => {
            const existingCol = columns.find(col => {
              const firstCol = col[0]
              return firstCol && Math.abs(firstCol.left - img.left) < 300
            })
            if (existingCol) {
              existingCol.push(img)
            } else {
              columns.push([img])
            }
          })

          // Sort each column by top position
          columns.forEach(col => col.sort((a, b) => a.top - b.top))

          return (
            <SwiperSlide key={spread.id} className="flex justify-center items-center p-[5vh_4vw] overflow-hidden">
              <div className="flex justify-center items-stretch gap-[clamp(1.125rem,3vw,2.25rem)] h-[75vh] origin-center">
                {columns.map((col, colIndex) => (
                  <div
                    key={colIndex}
                    className={`flex flex-col gap-[clamp(1.125rem,3vw,2.25rem)] flex-shrink-0 h-full ${col.length > 1 ? 'multi' : ''}`}
                  >
                    {col.map((img) => {
                      const url = imageUrls[img.imageId]
                      const hasCrop = img.crop !== 'original'
                      const aspectRatio = parseAspectRatio(img.crop)

                      const imgStyle: React.CSSProperties = {
                        objectPosition: img.cropPosition !== '50% 50%' ? img.cropPosition : undefined,
                        transform: img.cropZoom !== 1 ? `scale(${img.cropZoom})` : undefined,
                      }

                      if (hasCrop) {
                        const cropClass = `crop-${img.crop.replace(':', '-')}`
                        return (
                          <div
                            key={img.imageId}
                            className={`crop-wrapper overflow-hidden h-full flex-shrink-0 ${cropClass} ${col.length > 1 ? 'flex-1 h-auto min-h-0' : ''}`}
                            style={{ aspectRatio: aspectRatio > 0 ? aspectRatio : undefined }}
                          >
                            <img
                              src={url}
                              alt=""
                              loading="lazy"
                              className="w-full h-full object-cover cursor-zoom-in"
                              style={imgStyle}
                              onClick={handleImageClick}
                            />
                          </div>
                        )
                      }

                      return (
                        <img
                          key={img.imageId}
                          src={url}
                          alt=""
                          loading="lazy"
                          className={`h-full w-auto object-contain cursor-zoom-in ${col.length > 1 ? 'w-full h-auto' : ''}`}
                          style={{
                            ...imgStyle,
                            aspectRatio: `${img.width} / ${img.height}`
                          }}
                          onClick={handleImageClick}
                        />
                      )
                    })}
                  </div>
                ))}
              </div>
            </SwiperSlide>
          )
        })}

        {/* Footer slide */}
        <SwiperSlide className="flex justify-center items-center border-t border-gray-200 text-gray-400 text-xs tracking-[0.2em]">
          <span>End</span>
        </SwiperSlide>
      </Swiper>

      {/* Escape hint */}
      <div
        className="fixed top-4 left-4 text-xs text-gray-400 tracking-[0.1em] z-50 pointer-events-none transition-opacity duration-200"
        style={{ opacity: lbPhase !== 'closed' ? 0 : 1 }}
      >
        Press Esc to exit
      </div>

      {/* Page number */}
      <div className="fixed bottom-8 right-8 text-xs text-gray-400 tracking-[0.1em] z-50 pointer-events-none transition-opacity duration-200"
        style={{ opacity: lbPhase !== 'closed' ? 0 : 1 }}
      >
        {currentIndex > 0 && currentIndex < totalSlides - 1 && (
          `${currentIndex} / ${photoSpreads.length}`
        )}
      </div>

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
            background: 'rgba(252, 252, 252, 0.93)',
            backdropFilter: 'blur(18px) saturate(1.05)',
            WebkitBackdropFilter: 'blur(18px) saturate(1.05)',
            opacity: lbPhase !== 'closed' ? backdropOpacity : 0,
          }}
        />

        {/* Frame */}
        <figure
          ref={frameRef}
          className={`absolute overflow-hidden bg-white shadow-[0_26px_70px_rgba(0,0,0,0.13),0_2px_8px_rgba(0,0,0,0.06)] origin-top-left ${lbPhase !== 'closed' ? 'visible' : 'invisible'}`}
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
              transformOrigin: 'center',
            }}
          />
        </figure>

        {/* Close button */}
        <button
          className={`absolute text-gray-400 text-[0.6875rem] font-inherit tracking-[0.2em] uppercase select-none p-2 bg-transparent border-0 cursor-pointer hover:text-black transition-opacity duration-200 ${lbPhase !== 'closed' ? 'opacity-100 pointer-events-auto delay-[160ms]' : 'opacity-0 pointer-events-none'}`}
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
          className={`absolute left-1/2 -translate-x-1/2 text-gray-400 text-[0.6875rem] font-inherit tracking-[0.2em] uppercase select-none whitespace-nowrap transition-opacity duration-200 ${lbPhase !== 'closed' ? 'opacity-100 delay-[160ms]' : 'opacity-0'}`}
          style={{
            bottom: 'calc(3vh + env(safe-area-inset-bottom, 0px))',
          }}
        >
          Tap anywhere or press Esc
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

        @media (max-height: 500px) {
          .slide-header h1 { font-size: 2rem; letter-spacing: 0.3em; margin-left: 0.3em; }
          .slide-header .subtitle { font-size: 0.7rem; margin-top: 0.75rem; }
          .page-content { gap: 0.5rem; }
          .img-col { gap: 0.5rem; }
        }
      `}</style>
    </div>
  )
}
