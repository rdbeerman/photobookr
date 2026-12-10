import { useProjectStore } from '@/store'
import { cn, getAspectRatioLabel } from '@/lib/utils'
import type { AspectRatio, LayoutType, FrameSettings } from '@/types'
import {
  Square,
  Grid2X2,
  Move,
  Frame,
} from 'lucide-react'

// Custom layout icons that show the actual frame arrangements
function DualHorizontalIcon({ className }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <rect x="2" y="4" width="8" height="16" rx="1" />
      <rect x="14" y="4" width="8" height="16" rx="1" />
    </svg>
  )
}

function DualVerticalIcon({ className }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <rect x="4" y="2" width="16" height="8" rx="1" />
      <rect x="4" y="14" width="16" height="8" rx="1" />
    </svg>
  )
}

const ASPECT_RATIOS: AspectRatio[] = [
  'original',
  '1:1',
  '3:2',
  '2:3',
  '4:3',
  '16:9',
]

const LAYOUTS: { id: LayoutType; label: string; icon: React.FC<{ className?: string }> }[] = [
  { id: 'single', label: 'Single', icon: Square },
  { id: 'dual-horizontal', label: 'Side by Side', icon: DualHorizontalIcon },
  { id: 'dual-vertical', label: 'Stacked', icon: DualVerticalIcon },
  { id: 'quad', label: 'Grid', icon: Grid2X2 },
]

const defaultFrame: FrameSettings = {
  borderWidth: 0,
  borderColor: '#000000',
  borderRadius: 0,
  padding: 0,
  backgroundColor: 'transparent',
  shadow: 'none',
}

export function PropertiesPanel() {
  const project = useProjectStore((s) => s.project)
  const currentSpreadIndex = useProjectStore((s) => s.editor.currentSpreadIndex)
  const selectedImageId = useProjectStore((s) => s.editor.selectedImageId)
  const updatePageLayout = useProjectStore((s) => s.updatePageLayout)
  const updateImageCrop = useProjectStore((s) => s.updateImageCrop)
  const updateImageFrame = useProjectStore((s) => s.updateImageFrame)

  const spread = project?.spreads[currentSpreadIndex]

  // Find selected image placement
  let selectedPlacement: {
    spreadId: string
    pageId: string
    placementId: string
    crop: { aspectRatio: AspectRatio; position: string; zoom: number }
    frame: FrameSettings
  } | null = null

  if (spread && selectedImageId) {
    for (const page of spread.pages) {
      const placement = page.images.find((img) => img.imageId === selectedImageId)
      if (placement) {
        selectedPlacement = {
          spreadId: spread.id,
          pageId: page.id,
          placementId: placement.id,
          crop: placement.crop,
          frame: placement.frame ?? defaultFrame,
        }
        break
      }
    }
  }

  return (
    <aside className="w-64 border-l border-border flex flex-col flex-shrink-0">
      <div className="p-4 border-b border-border">
        <h2 className="font-medium text-sm">Properties</h2>
      </div>

      <div className="flex-1 overflow-y-auto p-4 space-y-6">
        {/* Page Layout Section */}
        {spread && spread.pages.length > 0 && (
          <section>
            <h3 className="text-xs font-medium text-muted-foreground uppercase tracking-wide mb-3">
              Page Layout
            </h3>
            <div className="grid grid-cols-3 gap-2">
              {LAYOUTS.map(({ id, label, icon: Icon }) => {
                const currentLayout = spread.pages[0]?.layout
                const isActive = currentLayout === id

                return (
                  <button
                    key={id}
                    onClick={() => {
                      for (const page of spread.pages) {
                        updatePageLayout(spread.id, page.id, id)
                      }
                    }}
                    className={cn(
                      'flex flex-col items-center gap-1 p-2 rounded-lg',
                      'border transition-colors',
                      isActive
                        ? 'border-foreground bg-accent'
                        : 'border-border hover:border-muted-foreground'
                    )}
                    title={label}
                  >
                    <Icon className="w-5 h-5" />
                    <span className="text-[10px]">{label}</span>
                  </button>
                )
              })}
            </div>
          </section>
        )}

        {/* Crop Settings */}
        {selectedPlacement && (
          <section>
            <h3 className="text-xs font-medium text-muted-foreground uppercase tracking-wide mb-3">
              Crop
            </h3>

            {/* Aspect Ratio */}
            <div className="space-y-2 mb-4">
              <label className="text-xs text-muted-foreground">
                Aspect Ratio
              </label>
              <div className="grid grid-cols-3 gap-1.5">
                {ASPECT_RATIOS.map((ratio) => (
                  <button
                    key={ratio}
                    onClick={() =>
                      updateImageCrop(
                        selectedPlacement!.spreadId,
                        selectedPlacement!.pageId,
                        selectedPlacement!.placementId,
                        { aspectRatio: ratio }
                      )
                    }
                    className={cn(
                      'px-2 py-1.5 text-xs rounded-md',
                      'border transition-colors',
                      selectedPlacement.crop.aspectRatio === ratio
                        ? 'border-foreground bg-accent'
                        : 'border-border hover:border-muted-foreground'
                    )}
                  >
                    {getAspectRatioLabel(ratio)}
                  </button>
                ))}
              </div>
            </div>

            {/* Zoom */}
            <div className="space-y-2 mb-4">
              <div className="flex items-center justify-between">
                <label className="text-xs text-muted-foreground">Zoom</label>
                <span className="text-xs tabular-nums">
                  {Math.round(selectedPlacement.crop.zoom * 100)}%
                </span>
              </div>
              <input
                type="range"
                min="1"
                max="2"
                step="0.01"
                value={selectedPlacement.crop.zoom}
                onChange={(e) =>
                  updateImageCrop(
                    selectedPlacement!.spreadId,
                    selectedPlacement!.pageId,
                    selectedPlacement!.placementId,
                    { zoom: parseFloat(e.target.value) }
                  )
                }
                className="w-full accent-foreground"
              />
            </div>

            {/* Position presets */}
            <div className="space-y-2">
              <label className="text-xs text-muted-foreground flex items-center gap-1">
                <Move className="w-3 h-3" />
                Position
              </label>
              <div className="grid grid-cols-3 gap-1.5">
                {[
                  { label: '↖', pos: '0% 0%' },
                  { label: '↑', pos: '50% 0%' },
                  { label: '↗', pos: '100% 0%' },
                  { label: '←', pos: '0% 50%' },
                  { label: '•', pos: '50% 50%' },
                  { label: '→', pos: '100% 50%' },
                  { label: '↙', pos: '0% 100%' },
                  { label: '↓', pos: '50% 100%' },
                  { label: '↘', pos: '100% 100%' },
                ].map(({ label, pos }) => (
                  <button
                    key={pos}
                    onClick={() =>
                      updateImageCrop(
                        selectedPlacement!.spreadId,
                        selectedPlacement!.pageId,
                        selectedPlacement!.placementId,
                        { position: pos }
                      )
                    }
                    className={cn(
                      'p-2 text-sm rounded-md',
                      'border transition-colors',
                      selectedPlacement.crop.position === pos
                        ? 'border-foreground bg-accent'
                        : 'border-border hover:border-muted-foreground'
                    )}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>
          </section>
        )}

        {/* Frame Section */}
        {selectedPlacement && (
          <section>
            <h3 className="text-xs font-medium text-muted-foreground uppercase tracking-wide mb-3 flex items-center gap-1">
              <Frame className="w-3 h-3" />
              Frame
            </h3>
            <div className="space-y-4">
              {/* Border Width */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <label className="text-xs text-muted-foreground">Border</label>
                  <span className="text-xs tabular-nums">
                    {selectedPlacement.frame.borderWidth}px
                  </span>
                </div>
                <input
                  type="range"
                  min="0"
                  max="10"
                  step="1"
                  value={selectedPlacement.frame.borderWidth}
                  onChange={(e) =>
                    updateImageFrame(
                      selectedPlacement!.spreadId,
                      selectedPlacement!.pageId,
                      selectedPlacement!.placementId,
                      { borderWidth: parseInt(e.target.value) }
                    )
                  }
                  className="w-full accent-foreground"
                />
              </div>

              {/* Border Color */}
              {selectedPlacement.frame.borderWidth > 0 && (
                <div className="space-y-2">
                  <label className="text-xs text-muted-foreground">Border Color</label>
                  <div className="flex gap-2">
                    {['#000000', '#ffffff', '#6b7280', '#3b82f6', '#ef4444'].map((color) => (
                      <button
                        key={color}
                        onClick={() =>
                          updateImageFrame(
                            selectedPlacement!.spreadId,
                            selectedPlacement!.pageId,
                            selectedPlacement!.placementId,
                            { borderColor: color }
                          )
                        }
                        className={cn(
                          'w-6 h-6 rounded-md border-2',
                          selectedPlacement.frame.borderColor === color
                            ? 'border-foreground ring-2 ring-foreground ring-offset-1'
                            : 'border-border'
                        )}
                        style={{ backgroundColor: color }}
                      />
                    ))}
                  </div>
                </div>
              )}

              {/* Border Radius */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <label className="text-xs text-muted-foreground">Rounded</label>
                  <span className="text-xs tabular-nums">
                    {selectedPlacement.frame.borderRadius}px
                  </span>
                </div>
                <input
                  type="range"
                  min="0"
                  max="32"
                  step="2"
                  value={selectedPlacement.frame.borderRadius}
                  onChange={(e) =>
                    updateImageFrame(
                      selectedPlacement!.spreadId,
                      selectedPlacement!.pageId,
                      selectedPlacement!.placementId,
                      { borderRadius: parseInt(e.target.value) }
                    )
                  }
                  className="w-full accent-foreground"
                />
              </div>

              {/* Padding */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <label className="text-xs text-muted-foreground">Padding</label>
                  <span className="text-xs tabular-nums">
                    {selectedPlacement.frame.padding}px
                  </span>
                </div>
                <input
                  type="range"
                  min="0"
                  max="24"
                  step="2"
                  value={selectedPlacement.frame.padding}
                  onChange={(e) =>
                    updateImageFrame(
                      selectedPlacement!.spreadId,
                      selectedPlacement!.pageId,
                      selectedPlacement!.placementId,
                      { padding: parseInt(e.target.value) }
                    )
                  }
                  className="w-full accent-foreground"
                />
              </div>

              {/* Background Color (visible when padding > 0) */}
              {selectedPlacement.frame.padding > 0 && (
                <div className="space-y-2">
                  <label className="text-xs text-muted-foreground">Background</label>
                  <div className="flex gap-2">
                    {['transparent', '#ffffff', '#f5f5f5', '#000000', '#1a1a1a'].map((color) => (
                      <button
                        key={color}
                        onClick={() =>
                          updateImageFrame(
                            selectedPlacement!.spreadId,
                            selectedPlacement!.pageId,
                            selectedPlacement!.placementId,
                            { backgroundColor: color }
                          )
                        }
                        className={cn(
                          'w-6 h-6 rounded-md border-2',
                          selectedPlacement.frame.backgroundColor === color
                            ? 'border-foreground ring-2 ring-foreground ring-offset-1'
                            : 'border-border',
                          color === 'transparent' && 'bg-[linear-gradient(45deg,#ccc_25%,transparent_25%,transparent_75%,#ccc_75%,#ccc),linear-gradient(45deg,#ccc_25%,transparent_25%,transparent_75%,#ccc_75%,#ccc)] bg-[length:8px_8px] bg-[position:0_0,4px_4px]'
                        )}
                        style={{ backgroundColor: color === 'transparent' ? undefined : color }}
                        title={color === 'transparent' ? 'Transparent' : color}
                      />
                    ))}
                  </div>
                </div>
              )}

              {/* Shadow */}
              <div className="space-y-2">
                <label className="text-xs text-muted-foreground">Shadow</label>
                <div className="grid grid-cols-4 gap-1.5">
                  {(['none', 'sm', 'md', 'lg'] as const).map((shadow) => (
                    <button
                      key={shadow}
                      onClick={() =>
                        updateImageFrame(
                          selectedPlacement!.spreadId,
                          selectedPlacement!.pageId,
                          selectedPlacement!.placementId,
                          { shadow }
                        )
                      }
                      className={cn(
                        'px-2 py-1.5 text-xs rounded-md capitalize',
                        'border transition-colors',
                        selectedPlacement.frame.shadow === shadow
                          ? 'border-foreground bg-accent'
                          : 'border-border hover:border-muted-foreground'
                      )}
                    >
                      {shadow}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </section>
        )}

        {/* No selection state */}
        {!selectedPlacement && spread && (
          <div className="text-sm text-muted-foreground text-center py-8">
            Select an image to edit its settings
          </div>
        )}
      </div>
    </aside>
  )
}
