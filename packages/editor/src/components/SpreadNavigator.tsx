import { Plus, Trash2, ChevronLeft, ChevronRight } from 'lucide-react'
import { useProjectStore } from '@/store'
import { cn } from '@/lib/utils'

export function SpreadNavigator() {
  const project = useProjectStore((s) => s.project)
  const currentSpreadIndex = useProjectStore((s) => s.editor.currentSpreadIndex)
  const setCurrentSpread = useProjectStore((s) => s.setCurrentSpread)
  const addSpread = useProjectStore((s) => s.addSpread)
  const removeSpread = useProjectStore((s) => s.removeSpread)
  const imageUrls = useProjectStore((s) => s.imageUrls)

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
          const isCover = spread.type === 'cover'

          return (
            <button
              key={spread.id}
              onClick={() => setCurrentSpread(index)}
              className={cn(
                'relative flex-shrink-0 rounded-md overflow-hidden',
                'border-2 transition-all',
                isActive
                  ? 'border-foreground ring-2 ring-foreground/20'
                  : 'border-border hover:border-muted-foreground'
              )}
              style={{
                width: isCover ? 64 : 112,
                height: 64,
              }}
            >
              {/* Thumbnail content */}
              <div
                className={cn(
                  'absolute inset-0 flex',
                  isCover ? '' : 'divide-x divide-border'
                )}
              >
                {spread.pages.map((page) => (
                  <div
                    key={page.id}
                    className="flex-1 bg-white flex items-center justify-center"
                  >
                    {page.images[0] && imageUrls[page.images[0].imageId] ? (
                      <img
                        src={imageUrls[page.images[0].imageId]}
                        alt=""
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <div className="w-full h-full bg-muted" />
                    )}
                  </div>
                ))}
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
            </button>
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
