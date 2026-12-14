import { useCallback, useMemo, useState } from 'react'
import { Check, ImagePlus, PanelLeftClose, PanelLeftOpen, Trash2, Wand2, X } from 'lucide-react'
import { unusedImages, usedImageIds, useProjectStore } from '@/store'
import { droppedFiles, importPhotos } from '@/lib/importPhotos'
import { useImageUrls } from '@/lib/useImageUrls'
import { cn, formatFileSize } from '@/lib/utils'
import type { ImageAsset } from '@/types'
import { confirmRemovePhoto, showAlert } from '@/lib/dialogs'

const COLLAPSED_KEY = 'photobookr-library-collapsed'

export function PhotoLibrary() {
  const project = useProjectStore((s) => s.project)
  const imageUrls = useImageUrls(useProjectStore((s) => Object.keys(s.project?.images ?? {}).join(',')).split(',').filter(Boolean))
  const addImages = useProjectStore((s) => s.addImages)
  const arrangeUnused = useProjectStore((s) => s.arrangeUnused)
  const unusedCount = useProjectStore((s) => (s.project ? unusedImages(s.project).length : 0))
  const removeImage = useProjectStore((s) => s.removeImage)
  const selectedImageId = useProjectStore((s) => s.editor.selectedImageId)
  const setSelectedImage = useProjectStore((s) => s.setSelectedImage)
  const setSelectedPlacement = useProjectStore((s) => s.setSelectedPlacement)

  const [isDraggingOver, setIsDraggingOver] = useState(false)
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null)

  const [collapsed, setCollapsed] = useState(
    () => localStorage.getItem(COLLAPSED_KEY) === 'true'
  )

  const toggleCollapsed = () => {
    localStorage.setItem(COLLAPSED_KEY, String(!collapsed))
    setCollapsed(!collapsed)
  }

  const images = project?.images ? Object.values(project.images) : []
  const spreads = project?.spreads
  const usedIds = useMemo(() => usedImageIds(spreads ?? []), [spreads])

  const handleFiles = useCallback(
    async (files: File[]) => {
      try {
        const { added, failed } = await importPhotos(files, (done, total) =>
          setProgress({ done, total })
        )
        addImages(added)
        if (failed.length) {
          showAlert({
            title: `Could not import ${failed.length === 1 ? '1 photo' : `${failed.length} photos`}`,
            message: failed.join('\n'),
          })
        }
      } finally {
        setProgress(null)
      }
    },
    [addImages]
  )

  const handleDrop = useCallback(
    (e: React.DragEvent) => {
      e.preventDefault()
      setIsDraggingOver(false)
      droppedFiles(e.dataTransfer).then(handleFiles)
    },
    [handleFiles]
  )

  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault()
    setIsDraggingOver(true)
  }

  const handleDragLeave = () => {
    setIsDraggingOver(false)
  }

  const handleFileInput = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files) {
      handleFiles(Array.from(e.target.files))
      e.target.value = ''
    }
  }

  const handleImageDragStart = (e: React.DragEvent, image: ImageAsset) => {
    e.dataTransfer.setData('application/photobookr-image', image.id)
    e.dataTransfer.effectAllowed = 'copy'
  }

  if (collapsed) {
    return (
      <aside className="w-12 border-r border-border flex flex-col items-center flex-shrink-0 py-3">
        <button
          onClick={toggleCollapsed}
          className="p-1.5 rounded-md text-muted-foreground hover:text-foreground hover:bg-muted transition-colors"
          title="Show photos"
          aria-label="Show photos"
          aria-expanded={false}
        >
          <PanelLeftOpen className="w-4 h-4" />
        </button>
      </aside>
    )
  }

  return (
    <aside className="w-64 border-r border-border flex flex-col flex-shrink-0">
      {/* Header */}
      <div className="p-4 border-b border-border flex items-center justify-between">
        <div className="flex items-center gap-2">
          <button
            onClick={toggleCollapsed}
            className="p-1.5 -ml-1.5 rounded-md text-muted-foreground hover:text-foreground hover:bg-muted transition-colors"
            title="Hide photos"
            aria-label="Hide photos"
            aria-expanded={true}
          >
            <PanelLeftClose className="w-4 h-4" />
          </button>
          <h2 className="font-medium text-sm">Photos</h2>
        </div>
        <label
          className={cn(
            'p-1.5 rounded-md cursor-pointer',
            'text-muted-foreground hover:text-foreground hover:bg-muted',
            'transition-colors'
          )}
        >
          <ImagePlus className="w-4 h-4" />
          <input
            type="file"
            accept="image/*"
            multiple
            className="sr-only"
            onChange={handleFileInput}
          />
        </label>
      </div>

      {unusedCount > 0 && (
        <button
          onClick={arrangeUnused}
          className="m-2 mb-0 flex items-center justify-center gap-2 py-2 rounded-lg text-xs bg-foreground text-background hover:opacity-90"
        >
          <Wand2 className="w-3.5 h-3.5" />
          Arrange {unusedCount} unused {unusedCount === 1 ? 'photo' : 'photos'}
        </button>
      )}

      {/* Drop zone / Grid */}
      <div
        className={cn(
          'flex-1 overflow-y-auto p-2',
          isDraggingOver && 'bg-accent'
        )}
        onDrop={handleDrop}
        onDragOver={handleDragOver}
        onDragLeave={handleDragLeave}
      >
        {images.length === 0 ? (
          <label
            className={cn(
              'flex flex-col items-center justify-center',
              'h-48 border-2 border-dashed border-border rounded-lg',
              'cursor-pointer hover:border-muted-foreground',
              'transition-colors text-center p-4'
            )}
          >
            <ImagePlus className="w-8 h-8 text-muted-foreground mb-2" />
            <span className="text-sm text-muted-foreground">
              Drop photos or a folder here, or click to upload. Your book is arranged for you.
            </span>
            <input
              type="file"
              accept="image/*"
              multiple
              className="sr-only"
              onChange={handleFileInput}
            />
          </label>
        ) : (
          <div className="grid grid-cols-2 gap-2">
            {images.map((image) => (
              <div
                key={image.id}
                draggable
                onDragStart={(e) => handleImageDragStart(e, image)}
                onClick={() => {
                  // Only one selection at a time, so Delete acts on what was clicked last
                  setSelectedPlacement(null)
                  setSelectedImage(image.id)
                }}
                className={cn(
                  'group relative aspect-square rounded-lg overflow-hidden',
                  'cursor-grab active:cursor-grabbing',
                  'ring-2 ring-transparent',
                  selectedImageId === image.id && 'ring-foreground'
                )}
              >
                <img
                  src={imageUrls[image.id]}
                  alt={image.filename}
                  className="w-full h-full object-cover"
                  loading="lazy"
                />

                {usedIds.has(image.id) && (
                  <div
                    className="absolute top-1.5 right-1.5 w-4 h-4 rounded-full bg-foreground text-background flex items-center justify-center shadow"
                    title="In the book"
                    aria-label="In the book"
                  >
                    <Check className="w-2.5 h-2.5" strokeWidth={3} />
                  </div>
                )}

                {/* Hover overlay */}
                <div
                  className={cn(
                    'absolute inset-0 bg-black/50 opacity-0',
                    'group-hover:opacity-100 transition-opacity',
                    'flex items-end p-1.5'
                  )}
                >
                  <span className="text-xs text-white truncate flex-1">
                    {formatFileSize(image.size)}
                  </span>
                  <button
                    onClick={async (e) => {
                      e.stopPropagation()
                      if (await confirmRemovePhoto()) {
                        removeImage(image.id)
                      }
                    }}
                    className="p-1 rounded hover:bg-white/20"
                  >
                    <Trash2 className="w-3 h-3 text-white" />
                  </button>
                </div>
              </div>
            ))}

            {/* Upload more */}
            <label
              className={cn(
                'aspect-square rounded-lg',
                'border-2 border-dashed border-border',
                'flex items-center justify-center',
                'cursor-pointer hover:border-muted-foreground',
                'transition-colors'
              )}
            >
              <ImagePlus className="w-6 h-6 text-muted-foreground" />
              <input
                type="file"
                accept="image/*"
                multiple
                className="sr-only"
                onChange={handleFileInput}
              />
            </label>
          </div>
        )}

        {/* Uploading indicator */}
        {progress && (
          <div className="fixed inset-0 bg-background/80 flex items-center justify-center z-50">
            <div className="text-center">
              <div className="w-8 h-8 border-2 border-foreground border-t-transparent rounded-full animate-spin mx-auto mb-2" />
              <p className="text-sm tabular-nums">
                Importing photo {progress.done + 1} of {progress.total}…
              </p>
            </div>
          </div>
        )}
      </div>

      {/* Selected image info */}
      {selectedImageId && project?.images[selectedImageId] && (
        <div className="p-3 border-t border-border">
          <div className="flex items-center justify-between mb-2">
            <span className="text-xs font-medium">Selected</span>
            <button
              onClick={() => setSelectedImage(null)}
              className="p-0.5 rounded hover:bg-muted"
            >
              <X className="w-3 h-3" />
            </button>
          </div>
          <p className="text-xs text-muted-foreground truncate">
            {project.images[selectedImageId]?.filename}
          </p>
          <p className="text-xs text-muted-foreground">
            {project.images[selectedImageId]?.width} ×{' '}
            {project.images[selectedImageId]?.height}
          </p>
        </div>
      )}
    </aside>
  )
}
