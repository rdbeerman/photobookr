import { Plus, Trash2, ChevronLeft, ChevronRight } from 'lucide-react'
import { useProjectStore } from '@/store'
import { useImageUrls } from '@/lib/useImageUrls'
import { spreadRatio } from '@/lib/layout'
import { cn } from '@/lib/utils'
import { SpreadView } from './SpreadView'

export function SpreadNavigator() {
  const project = useProjectStore((s) => s.project)
  const currentSpreadIndex = useProjectStore((s) => s.editor.currentSpreadIndex)
  const setCurrentSpread = useProjectStore((s) => s.setCurrentSpread)
  const addSpread = useProjectStore((s) => s.addSpread)
  const removeSpread = useProjectStore((s) => s.removeSpread)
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

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'ArrowLeft') {
      handlePrev()
    } else if (e.key === 'ArrowRight') {
      handleNext()
    }
  }

  return (
    <div
      className="h-28 border-t border-border flex items-center px-4 gap-3 flex-shrink-0 bg-background"
      onKeyDown={handleKeyDown}
      tabIndex={0}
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
              onKeyDown={(e) => {
                if (e.target === e.currentTarget && (e.key === 'Enter' || e.key === ' ')) {
                  e.preventDefault()
                  setCurrentSpread(index)
                }
              }}
              className={cn(
                'relative flex-shrink-0 rounded-md overflow-hidden cursor-pointer',
                'border-2 transition-all',
                isActive
                  ? 'border-foreground ring-2 ring-foreground/20'
                  : 'border-border hover:border-muted-foreground'
              )}
              style={{
                width: 64 * spreadRatio(spread),
                height: 64,
              }}
            >
              {/* Thumbnail content */}
              <div className="absolute inset-0 bg-white">
                <SpreadView spread={spread} images={project.images} imageUrls={imageUrls} />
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
              {index > 0 && isActive && (
                <button
                  onClick={(e) => {
                    e.stopPropagation()
                    if (confirm('Delete this spread?')) {
                      removeSpread(spread.id)
                    }
                  }}
                  className={cn(
                    'absolute top-0.5 right-0.5',
                    'p-0.5 rounded bg-red-500/80 hover:bg-red-500',
                    'text-white transition-colors'
                  )}
                >
                  <Trash2 className="w-3 h-3" />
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
