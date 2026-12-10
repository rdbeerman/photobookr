import { useRef, useState } from 'react'
import { Plus, Trash2, ChevronLeft, ChevronRight } from 'lucide-react'
import { useProjectStore } from '@/store'
import { useImageUrls } from '@/lib/useImageUrls'
import { spreadRatio } from '@/lib/layout'
import { cn } from '@/lib/utils'
import { PLACEMENT_DRAG } from '@/lib/dragTypes'
import { SpreadView } from './SpreadView'
import { TitlePage } from './TitlePage'
import { showConfirm } from '@/lib/dialogs'

/** How long a dragged photo hovers over a thumbnail before that page opens */
const HOVER_OPEN_MS = 600

export function SpreadNavigator() {
  const project = useProjectStore((s) => s.project)
  const currentSpreadIndex = useProjectStore((s) => s.editor.currentSpreadIndex)
  const setCurrentSpread = useProjectStore((s) => s.setCurrentSpread)
  const addSpread = useProjectStore((s) => s.addSpread)
  const removeSpread = useProjectStore((s) => s.removeSpread)
  const movePlacement = useProjectStore((s) => s.movePlacement)
  const [dropTarget, setDropTarget] = useState<string | null>(null)
  const hover = useRef<{ index: number; timer: number } | null>(null)
  const imageUrls = useImageUrls(
    project?.spreads.flatMap((s) => s.pages.flatMap((p) => p.images.map((i) => i.imageId))) ?? []
  )

  if (!project) return null

  const spreads = project.spreads

  const handlePrev = () => {
    if (currentSpreadIndex > 0) {
      setCurrentSpread(currentSpreadIndex - 1)
    }
  }

  const handleNext = () => {
    if (currentSpreadIndex < spreads.length - 1) {
      setCurrentSpread(currentSpreadIndex + 1)
    }
  }

  const endHover = () => {
    if (hover.current) window.clearTimeout(hover.current.timer)
    hover.current = null
    setDropTarget(null)
  }

  return (
    <div
      className="h-28 border-t border-border flex items-center px-4 gap-3 flex-shrink-0 bg-background"
    >
      {/* Prev button */}
      <button
        onClick={handlePrev}
        disabled={currentSpreadIndex === 0}
        className={cn(
          'p-2 rounded-lg',
          'text-muted-foreground hover:text-foreground hover:bg-muted',
          'transition-colors disabled:opacity-30 disabled:cursor-not-allowed'
        )}
      >
        <ChevronLeft className="w-5 h-5" />
      </button>

      {/* Spread thumbnails */}
      <div className="flex-1 flex items-center gap-2 overflow-x-auto scrollbar-hide py-2">
        {spreads.map((spread, index) => {
          const isActive = index === currentSpreadIndex

          return (
            <div
              key={spread.id}
              role="button"
              tabIndex={0}
              aria-label={index === 0 ? 'Cover' : `Spread ${index}`}
              onClick={() => setCurrentSpread(index)}
              onDragOver={(e) => {
                if (!e.dataTransfer.types.includes(PLACEMENT_DRAG)) return
                e.preventDefault()
                if (hover.current?.index === index) return
                endHover()
                setDropTarget(spread.id)
                hover.current = {
                  index,
                  timer: window.setTimeout(() => setCurrentSpread(index), HOVER_OPEN_MS),
                }
              }}
              onDragLeave={(e) => {
                // Moving between the thumbnail's own children isn't leaving it
                if (!e.currentTarget.contains(e.relatedTarget as Node | null)) endHover()
              }}
              onDrop={(e) => {
                const placementId = e.dataTransfer.getData(PLACEMENT_DRAG)
                endHover()
                if (!placementId) return
                e.preventDefault()
                movePlacement(placementId, spread.id, spread.pages[0]!.id)
              }}
              onKeyDown={(e) => {
                if (e.target === e.currentTarget && (e.key === 'Enter' || e.key === ' ')) {
                  e.preventDefault()
                  setCurrentSpread(index)
                }
              }}
              className={cn(
                'group relative flex-shrink-0 rounded-md overflow-hidden cursor-pointer',
                'border-2 transition-all',
                isActive
                  ? 'border-foreground ring-2 ring-foreground/20'
                  : 'border-border hover:border-muted-foreground',
                dropTarget === spread.id && 'border-blue-500 ring-2 ring-blue-400'
              )}
              style={{
                width: 64 * spreadRatio(spread),
                height: 64,
              }}
            >
              {/* Thumbnail content */}
              <div className="absolute inset-0 bg-[var(--book-bg)]">
                {spread.type === 'cover' ? (
                  <TitlePage
                    meta={project.meta}
                    photo={spread.pages[0]!.images.length > 0 && (
                      <SpreadView spread={spread} images={project.images} imageUrls={imageUrls} />
                    )}
                  />
                ) : (
                  <SpreadView spread={spread} images={project.images} imageUrls={imageUrls} />
                )}
              </div>

              {/* Spread number */}
              <div
                className={cn(
                  'absolute bottom-0.5 right-0.5',
                  'text-[10px] px-1 rounded',
                  'bg-black/50 text-white'
                )}
              >
                {index === 0 ? 'Cover' : index}
              </div>

              {/* Delete button (not for cover) */}
              {index > 0 && (
                <button
                  onClick={async (e) => {
                    e.stopPropagation()
                    if (
                      await showConfirm({
                        title: 'Delete this spread?',
                        message: 'Its photos stay in the library.',
                        confirmLabel: 'Delete',
                        destructive: true,
                      })
                    ) {
                      removeSpread(spread.id)
                    }
                  }}
                  className="absolute top-1 right-1 p-1.5 rounded-full bg-black/50 hover:bg-black/70 text-white opacity-0 group-hover:opacity-100 focus-visible:opacity-100 transition-opacity"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          )
        })}

        {/* Add spread button */}
        <button
          onClick={() => addSpread()}
          className={cn(
            'flex-shrink-0 w-14 h-16 rounded-md',
            'border-2 border-dashed border-border',
            'flex items-center justify-center',
            'text-muted-foreground hover:text-foreground hover:border-muted-foreground',
            'transition-colors'
          )}
        >
          <Plus className="w-5 h-5" />
        </button>
      </div>

      {/* Next button */}
      <button
        onClick={handleNext}
        disabled={currentSpreadIndex === spreads.length - 1}
        className={cn(
          'p-2 rounded-lg',
          'text-muted-foreground hover:text-foreground hover:bg-muted',
          'transition-colors disabled:opacity-30 disabled:cursor-not-allowed'
        )}
      >
        <ChevronRight className="w-5 h-5" />
      </button>

      {/* Page indicator */}
      <div className="text-sm text-muted-foreground tabular-nums">
        {currentSpreadIndex + 1} / {spreads.length}
      </div>
    </div>
  )
}
