import { cropStyle, layoutPage } from '@/lib/layout'
import type { ImageAsset, Spread } from '@/types'

interface SpreadViewProps {
  spread: Spread
  images: Record<string, ImageAsset>
  imageUrls: Record<string, string>
  onPhotoClick?: (e: React.MouseEvent<HTMLImageElement>) => void
}

/** Read-only rendering of a spread. Fills its parent, which sets the size. */
export function SpreadView({ spread, images, imageUrls, onPhotoClick }: SpreadViewProps) {
  return (
    <div className="flex w-full h-full">
      {spread.pages.map((page) => (
        <div key={page.id} className="relative flex-1 h-full">
          {layoutPage(page, images).items.map(({ placement, left, top, width, height }) => (
            <div
              key={placement.id}
              className="crop-wrapper absolute overflow-hidden"
              style={{ left: `${left}%`, top: `${top}%`, width: `${width}%`, height: `${height}%` }}
            >
              {imageUrls[placement.imageId] && (
                <img
                  src={imageUrls[placement.imageId]}
                  alt=""
                  draggable={false}
                  className={`w-full h-full object-cover ${onPhotoClick ? 'cursor-zoom-in' : ''}`}
                  style={cropStyle(placement.crop)}
                  onClick={onPhotoClick}
                />
              )}
            </div>
          ))}
        </div>
      ))}
    </div>
  )
}
