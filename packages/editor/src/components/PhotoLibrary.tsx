import { useCallback, useState } from 'react'
import { ImagePlus, Trash2, X } from 'lucide-react'
import { useProjectStore } from '@/store'
import { storage } from '@/lib/storage'
import { useImageUrls } from '@/lib/useImageUrls'
import { cn, formatFileSize } from '@/lib/utils'
import type { ImageAsset } from '@/types'

export function PhotoLibrary() {
  const project = useProjectStore((s) => s.project)
  const imageUrls = useImageUrls(useProjectStore((s) => Object.keys(s.project?.images ?? {}).join(',')).split(',').filter(Boolean))
  const addImage = useProjectStore((s) => s.addImage)
  const removeImage = useProjectStore((s) => s.removeImage)
  const selectedImageId = useProjectStore((s) => s.editor.selectedImageId)
  const setSelectedImage = useProjectStore((s) => s.setSelectedImage)

  const [isDraggingOver, setIsDraggingOver] = useState(false)
  const [isUploading, setIsUploading] = useState(false)

  const images = project?.images ? Object.values(project.images) : []

  const handleFiles = useCallback(
    async (files: FileList | File[]) => {
      const imageFiles = Array.from(files).filter((f) =>
        f.type.startsWith('image/')
      )
      if (imageFiles.length === 0) return

      setIsUploading(true)

      try {
        for (const file of imageFiles) {
          const asset = await storage.uploadImage(file)
          const url = await storage.getImageUrl(asset.id, 'optimized')
          addImage(asset, url)
        }
      } catch (error) {
        console.error('Upload failed:', error)
        alert('Failed to upload some images')
      } finally {
        setIsUploading(false)
      }
    },
    [addImage]
  )

  const handleDrop = useCallback(
    (e: React.DragEvent) => {
      e.preventDefault()
      setIsDraggingOver(false)
      handleFiles(e.dataTransfer.files)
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
      handleFiles(e.target.files)
      e.target.value = ''
    }
  }

  const handleImageDragStart = (e: React.DragEvent, image: ImageAsset) => {
    e.dataTransfer.setData('application/photobookr-image', image.id)
    e.dataTransfer.effectAllowed = 'copy'
  }

  return (
    <aside className="w-64 border-r border-border flex flex-col flex-shrink-0">
      {/* Header */}
      <div className="p-4 border-b border-border flex items-center justify-between">
        <h2 className="font-medium text-sm">Photos</h2>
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
              Drop photos here or click to upload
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
                onClick={() => setSelectedImage(image.id)}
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
                    onClick={(e) => {
                      e.stopPropagation()
                      if (confirm('Remove this photo?')) {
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
        {isUploading && (
          <div className="fixed inset-0 bg-background/80 flex items-center justify-center z-50">
            <div className="text-center">
              <div className="w-8 h-8 border-2 border-foreground border-t-transparent rounded-full animate-spin mx-auto mb-2" />
              <p className="text-sm">Uploading photos...</p>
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
