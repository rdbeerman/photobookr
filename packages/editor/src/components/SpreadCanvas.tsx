import { useCallback, useEffect, useState } from 'react'
import { ImageIcon, Trash2 } from 'lucide-react'
import { useProjectStore } from '@/store'
import { storage } from '@/lib/storage'
import { cn, parseAspectRatio } from '@/lib/utils'
import type { Page, ImagePlacement, FrameSettings } from '@/types'

export function SpreadCanvas() {
  const project = useProjectStore((s) => s.project)
  const currentSpreadIndex = useProjectStore((s) => s.editor.currentSpreadIndex)
  const selectedImageId = useProjectStore((s) => s.editor.selectedImageId)
  const setSelectedImage = useProjectStore((s) => s.setSelectedImage)
  const imageUrls = useProjectStore((s) => s.imageUrls)
  const setImageUrl = useProjectStore((s) => s.setImageUrl)
  const addImage = useProjectStore((s) => s.addImage)
  const addImageToPage = useProjectStore((s) => s.addImageToPage)
  const removeImageFromPage = useProjectStore((s) => s.removeImageFromPage)

  const spread = project?.spreads[currentSpreadIndex]

  const [isDraggingOver, setIsDraggingOver] = useState<string | null>(null)
  const [isUploading, setIsUploading] = useState(false)

  // Load optimized URLs for images in view
  useEffect(() => {
    if (!spread) return

    for (const page of spread.pages) {
      for (const placement of page.images) {
        if (!imageUrls[placement.imageId]) {
          storage.getImageUrl(placement.imageId, 'optimized').then((url) => {
            setImageUrl(placement.imageId, url)
          }).catch(() => {
            // Image might not exist
          })
        }
      }
    }
  }, [spread, imageUrls, setImageUrl])

  const handleDrop = useCallback(
    async (e: React.DragEvent, pageId: string) => {
      e.preventDefault()
      setIsDraggingOver(null)

      // Check if it's an image from the photo library
      const imageId = e.dataTransfer.getData('application/photobookr-image')
      if (imageId && spread) {
        addImageToPage(spread.id, pageId, imageId)
        return
      }

      // Handle file drops from the file system
      const files = Array.from(e.dataTransfer.files).filter((f) =>
        f.type.startsWith('image/')
      )
      if (files.length === 0 || !spread) return

      setIsUploading(true)
      try {
        for (const file of files) {
          const asset = await storage.uploadImage(file)
          const url = await storage.getImageUrl(asset.id, 'thumbnail')
          addImage(asset, url)
          addImageToPage(spread.id, pageId, asset.id)
        }
      } catch (error) {
        console.error('Upload failed:', error)
        alert('Failed to upload some images')
      } finally {
        setIsUploading(false)
      }
    },
    [spread, addImageToPage, addImage]
  )

  const handleDragOver = (e: React.DragEvent, pageId: string) => {
    e.preventDefault()
    setIsDraggingOver(pageId)
  }

  const handleDragLeave = () => {
    setIsDraggingOver(null)
  }

  if (!spread) {
    return (
      <div className="flex-1 flex items-center justify-center text-muted-foreground">
        No spread selected
      </div>
    )
  }

  const isCover = spread.type === 'cover'

  // Calculate spread dimensions based on available space
  // Photobook spreads are landscape: A4 landscape is ~1.41:1, a spread is ~2.82:1
  const spreadAspect = isCover ? 1.41 : 2.82

  return (
    <div className="relative flex-1 flex items-center justify-center p-8 bg-muted/30 overflow-hidden">
      <div
        className={cn(
          'flex gap-px bg-white shadow-lg rounded-sm',
          'w-[90%] max-w-5xl'
        )}
        style={{
          aspectRatio: spreadAspect,
        }}
      >
        {spread.pages.map((page, pageIndex) => (
          <PageCanvas
            key={page.id}
            page={page}
            spreadId={spread.id}
            pageIndex={pageIndex}
            isCover={isCover}
            imageUrls={imageUrls}
            isDraggingOver={isDraggingOver === page.id}
            selectedImageId={selectedImageId}
            onDrop={(e) => handleDrop(e, page.id)}
            onDragOver={(e) => handleDragOver(e, page.id)}
            onDragLeave={handleDragLeave}
            onSelectImage={setSelectedImage}
            onRemoveImage={(placementId) =>
              removeImageFromPage(spread.id, page.id, placementId)
            }
          />
        ))}
      </div>

      {/* Uploading indicator */}
      {isUploading && (
        <div className="absolute inset-0 bg-background/80 flex items-center justify-center z-50">
          <div className="text-center">
            <div className="w-8 h-8 border-2 border-foreground border-t-transparent rounded-full animate-spin mx-auto mb-2" />
            <p className="text-sm">Uploading photos...</p>
          </div>
        </div>
      )}
    </div>
  )
}

interface PageCanvasProps {
  page: Page
  spreadId: string
  pageIndex: number
  isCover: boolean
  imageUrls: Record<string, string>
  isDraggingOver: boolean
  selectedImageId: string | null
  onDrop: (e: React.DragEvent) => void
  onDragOver: (e: React.DragEvent) => void
  onDragLeave: () => void
  onSelectImage: (imageId: string) => void
  onRemoveImage: (placementId: string) => void
}

function PageCanvas({
  page,
  isCover,
  imageUrls,
  isDraggingOver,
  selectedImageId,
  onDrop,
  onDragOver,
  onDragLeave,
  onSelectImage,
  onRemoveImage,
}: PageCanvasProps) {
  const project = useProjectStore((s) => s.project)

  return (
    <div
      className={cn(
        'relative flex-1 p-4',
        'border border-transparent transition-colors',
        isDraggingOver && 'border-foreground/30 bg-accent/50'
      )}
      onDrop={onDrop}
      onDragOver={onDragOver}
      onDragLeave={onDragLeave}
    >
      {page.images.length === 0 ? (
        // Empty page placeholder
        <div
          className={cn(
            'absolute inset-4',
            'border-2 border-dashed border-border rounded-lg',
            'flex flex-col items-center',
            'text-muted-foreground',
            isCover && page.type === 'fullcover' ? 'justify-end pb-16' : 'justify-center'
          )}
        >
          <ImageIcon className="w-8 h-8 mb-2 opacity-50" />
          <p className="text-sm">Drop photos here</p>
        </div>
      ) : (
        // Render images based on layout
        <div
          className={cn(
            'h-full w-full overflow-hidden',
            getLayoutClasses(page.layout, page.images.length)
          )}
        >
          {page.images.map((placement) => (
            <ImageSlot
              key={placement.id}
              placement={placement}
              imageUrl={imageUrls[placement.imageId]}
              asset={project?.images[placement.imageId]}
              isSelected={selectedImageId === placement.imageId}
              onSelect={() => onSelectImage(placement.imageId)}
              onRemove={() => onRemoveImage(placement.id)}
            />
          ))}
        </div>
      )}

      {/* Cover title overlay */}
      {isCover && page.type === 'fullcover' && (
        <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none">
          <h1
            className="text-3xl font-light tracking-[0.3em] uppercase"
            style={{
              color: project?.theme.foreground,
              textShadow: page.images.length > 0 ? '0 2px 4px rgba(0,0,0,0.3)' : 'none',
            }}
          >
            {project?.meta.title}
          </h1>
        </div>
      )}
    </div>
  )
}

const defaultFrame: FrameSettings = {
  borderWidth: 0,
  borderColor: '#000000',
  borderRadius: 0,
  padding: 0,
  backgroundColor: 'transparent',
  shadow: 'none',
}

const shadowClasses = {
  none: '',
  sm: 'shadow-sm',
  md: 'shadow-md',
  lg: 'shadow-lg',
}

interface ImageSlotProps {
  placement: ImagePlacement
  imageUrl?: string
  asset?: { width: number; height: number }
  isSelected: boolean
  onSelect: () => void
  onRemove: () => void
}

function ImageSlot({ placement, imageUrl, asset, isSelected, onSelect, onRemove }: ImageSlotProps) {
  const aspectRatio = parseAspectRatio(placement.crop.aspectRatio)
  const naturalRatio = asset ? asset.width / asset.height : 1
  const frame = placement.frame ?? defaultFrame

  return (
    <div
      className={cn(
        'group relative overflow-hidden bg-muted cursor-pointer',
        shadowClasses[frame.shadow]
      )}
      style={{
        aspectRatio: aspectRatio > 0 ? aspectRatio : naturalRatio,
        borderWidth: frame.borderWidth,
        borderColor: frame.borderColor,
        borderStyle: frame.borderWidth > 0 ? 'solid' : 'none',
        borderRadius: frame.borderRadius,
        padding: frame.padding,
        backgroundColor: frame.backgroundColor,
      }}
      onClick={onSelect}
    >
      <div
        className="w-full h-full overflow-hidden"
        style={{
          borderRadius: Math.max(0, frame.borderRadius - frame.borderWidth),
        }}
      >
        {imageUrl ? (
          <img
            src={imageUrl}
            alt=""
            className="w-full h-full object-cover"
            style={{
              objectPosition: placement.crop.position,
              transform: `scale(${placement.crop.zoom})`,
            }}
            loading="lazy"
          />
        ) : (
          <div className="w-full h-full image-loading" />
        )}
      </div>

      {/* Hover controls */}
      <div
        className={cn(
          'absolute inset-0 bg-black/40 opacity-0',
          'group-hover:opacity-100 transition-opacity',
          'flex items-center justify-center gap-2'
        )}
      >
        <button
          onClick={onRemove}
          className={cn(
            'p-2 rounded-full bg-white/20 hover:bg-white/30',
            'text-white transition-colors'
          )}
          title="Remove from page"
        >
          <Trash2 className="w-4 h-4" />
        </button>
      </div>
    </div>
  )
}

function getLayoutClasses(layout: Page['layout'], imageCount: number): string {
  // Auto-detect layout based on image count if not specified
  const effectiveLayout = layout === 'single' && imageCount > 1
    ? `auto-${imageCount}`
    : layout

  switch (effectiveLayout) {
    case 'single':
      return 'flex items-center justify-center'
    case 'dual-horizontal':
    case 'auto-2':
      return 'grid grid-cols-2 gap-2'
    case 'dual-vertical':
      return 'grid grid-rows-2 gap-2'
    case 'triple-left':
    case 'auto-3':
      return 'grid grid-cols-2 gap-2 [&>*:first-child]:row-span-2'
    case 'triple-right':
      return 'grid grid-cols-2 gap-2 [&>*:last-child]:row-span-2'
    case 'quad':
    case 'auto-4':
      return 'grid grid-cols-2 grid-rows-2 gap-2'
    default:
      return 'flex flex-wrap gap-2'
  }
}
