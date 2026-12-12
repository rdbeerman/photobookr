import { useState } from 'react'
import { Maximize2, RotateCcw, Shuffle, Trash2 } from 'lucide-react'
import { useProjectStore } from '@/store'
import { cn } from '@/lib/utils'
import {
  BLEED,
  DEFAULT_GAP,
  MAX_GAP,
  PAGE_HEIGHT,
  fillRatios,
  getArrangements,
  layoutPage,
  pageWidth,
  parseRatio,
  solveLayout,
} from '@/lib/layout'
import type { ImagePlacement, Page } from '@/types'

const RATIOS = [
  { value: 'original', label: 'Original' },
  { value: '1:1', label: '1:1' },
  { value: '3:2', label: '3:2' },
  { value: '2:3', label: '2:3' },
  { value: '4:3', label: '4:3' },
  { value: '3:4', label: '3:4' },
  { value: '16:9', label: '16:9' },
]

const buttonClass = 'rounded-md border transition-colors'
const activeClass = 'border-foreground bg-accent'
const idleClass = 'border-border hover:border-muted-foreground'

export function PropertiesPanel() {
  const spread = useProjectStore((s) => s.project?.spreads[s.editor.currentSpreadIndex])
  const selectedId = useProjectStore((s) => s.editor.selectedPlacementId)

  if (!spread) return null

  const selectedPage = spread.pages.find((p) => p.images.some((i) => i.id === selectedId))
  const placement = selectedPage?.images.find((i) => i.id === selectedId)
  const pages = selectedPage ? [selectedPage] : spread.pages.filter((p) => p.images.length > 0)

  return (
    <aside className="w-64 border-l border-border flex flex-col flex-shrink-0">
      <div className="flex-1 overflow-y-auto p-4 space-y-6">
        {spread.type === 'cover' && <TitleSettings />}

        {selectedPage && placement && (
          <PhotoSettings
            key={placement.id}
            spreadId={spread.id}
            pageId={selectedPage.id}
            placement={placement}
            isBleed={
              selectedPage.images.length === 1 && selectedPage.layout === BLEED
            }
          />
        )}

        {pages.map((page) => (
          <PageSettings
            key={page.id}
            spreadId={spread.id}
            page={page}
            title={spread.type === 'cover' ? 'Cover' : 'Page'}
          />
        ))}

        {pages.length === 0 && spread.type !== 'cover' && (
          <p className="text-sm text-muted-foreground text-center py-8">
            Drag photos onto a page to get started
          </p>
        )}
      </div>
    </aside>
  )
}

function SectionTitle({ children }: { children: React.ReactNode }) {
  return (
    <h3 className="text-xs font-medium text-muted-foreground uppercase tracking-wide mb-3">
      {children}
    </h3>
  )
}

function TitleSettings() {
  const meta = useProjectStore((s) => s.project?.meta)
  const updateProjectMeta = useProjectStore((s) => s.updateProjectMeta)

  if (!meta) return null

  const field = (key: 'title' | 'subtitle', label: string) => (
    <label className="block text-xs text-muted-foreground">
      {label}
      <input
        type="text"
        value={meta[key] ?? ''}
        onChange={(e) => updateProjectMeta({ [key]: e.target.value })}
        className="mt-1 w-full px-2 py-1.5 text-sm text-foreground rounded-md bg-muted"
      />
    </label>
  )

  return (
    <section className="space-y-3">
      <SectionTitle>Title page</SectionTitle>
      {field('title', 'Title')}
      {field('subtitle', 'Subtitle')}
      <label className="flex items-center gap-2 text-xs cursor-pointer">
        <input
          type="checkbox"
          checked={meta.scrollHint !== false}
          onChange={(e) => updateProjectMeta({ scrollHint: e.target.checked })}
          className="accent-foreground"
        />
        Show "Scroll to explore"
      </label>
      <label className="flex items-center gap-2 text-xs cursor-pointer">
        <input
          type="checkbox"
          checked={meta.endPage !== false}
          onChange={(e) => updateProjectMeta({ endPage: e.target.checked })}
          className="accent-foreground"
        />
        Show "End" page
      </label>
      <p className="text-xs text-muted-foreground">Drop a photo on the page to add one (optional).</p>
    </section>
  )
}

function PhotoSettings({
  spreadId,
  pageId,
  placement,
  isBleed,
}: {
  spreadId: string
  pageId: string
  placement: ImagePlacement
  isBleed: boolean
}) {
  const updateImageCrop = useProjectStore((s) => s.updateImageCrop)
  const removeImageFromPage = useProjectStore((s) => s.removeImageFromPage)
  const { aspectRatio, zoom, position } = placement.crop
  const isCustom = !RATIOS.some((r) => r.value === aspectRatio)
  const [showCustom, setShowCustom] = useState(isCustom)

  const setCrop = (crop: Partial<ImagePlacement['crop']>) =>
    updateImageCrop(spreadId, pageId, placement.id, crop)

  return (
    <section>
      <SectionTitle>Photo</SectionTitle>

      {isBleed && (
        <p className="text-xs text-muted-foreground">
          Full bleed: the page sets the shape. Pick another arrangement to choose a ratio.
        </p>
      )}

      <div className={cn('grid grid-cols-4 gap-1.5', isBleed && 'hidden')}>
        {RATIOS.map(({ value, label }) => (
          <button
            key={value}
            onClick={() => {
              setShowCustom(false)
              setCrop({ aspectRatio: value })
            }}
            aria-pressed={aspectRatio === value}
            className={cn(
              buttonClass,
              'py-1.5 text-xs',
              value === 'original' && 'col-span-2',
              aspectRatio === value ? activeClass : idleClass
            )}
          >
            {label}
          </button>
        ))}
        <button
          onClick={() => setShowCustom(true)}
          aria-pressed={isCustom}
          className={cn(buttonClass, 'col-span-3 py-1.5 text-xs', isCustom ? activeClass : idleClass)}
        >
          Custom
        </button>
      </div>

      {!isBleed && (showCustom || isCustom) && (
        <CustomRatio
          key={aspectRatio}
          value={aspectRatio}
          onChange={(value) => setCrop({ aspectRatio: value })}
        />
      )}

      <div className="mt-4 space-y-2">
        <div className="flex items-center justify-between">
          <label htmlFor="zoom" className="text-xs text-muted-foreground">Zoom</label>
          <span className="text-xs tabular-nums">{Math.round(zoom * 100)}%</span>
        </div>
        <input
          id="zoom"
          type="range"
          min="1"
          max="3"
          step="0.01"
          value={zoom}
          onChange={(e) => setCrop({ zoom: parseFloat(e.target.value) })}
          className="w-full accent-foreground"
        />
        <p className="text-xs text-muted-foreground">
          Drag the photo to reposition it, scroll to zoom. Use the handle in its corner to move it elsewhere. Drop a library photo on it to replace it.
        </p>
      </div>

      <div className="mt-3 flex gap-1.5">
        <button
          onClick={() => setCrop({ aspectRatio: 'original', zoom: 1, position: '50% 50%' })}
          disabled={aspectRatio === 'original' && zoom === 1 && position === '50% 50%'}
          className={cn(buttonClass, idleClass, 'flex-1 flex items-center justify-center gap-1.5 py-1.5 text-xs disabled:opacity-40')}
        >
          <RotateCcw className="w-3 h-3" />
          Reset crop
        </button>
        <button
          onClick={() => removeImageFromPage(spreadId, pageId, placement.id)}
          className={cn(buttonClass, idleClass, 'flex-1 flex items-center justify-center gap-1.5 py-1.5 text-xs')}
        >
          <Trash2 className="w-3 h-3" />
          Remove
        </button>
      </div>
    </section>
  )
}

function CustomRatio({ value, onChange }: { value: string; onChange: (value: string) => void }) {
  const [initialW = '', initialH = ''] = parseRatio(value) ? value.split(':') : []
  const round = (v: string) => (v ? String(Math.round(Number(v) * 100) / 100) : '')
  const [w, setW] = useState(round(initialW))
  const [h, setH] = useState(round(initialH))

  const apply = () => {
    const next = `${w}:${h}`
    const ratio = parseRatio(next)
    // Very extreme shapes make a page unusable
    if (ratio && ratio >= 0.2 && ratio <= 5) onChange(next)
  }

  const input = (label: string, v: string, set: (v: string) => void) => (
    <input
      type="number"
      min="0"
      step="any"
      aria-label={label}
      placeholder={label}
      value={v}
      onChange={(e) => set(e.target.value)}
      className="w-full min-w-0 px-2 py-1 text-xs rounded-md bg-muted"
    />
  )

  return (
    <form
      className="mt-2 flex items-center gap-1.5"
      onSubmit={(e) => {
        e.preventDefault()
        apply()
      }}
    >
      {input('Width', w, setW)}
      <span className="text-xs text-muted-foreground">:</span>
      {input('Height', h, setH)}
      <button type="submit" className={cn(buttonClass, idleClass, 'px-2 py-1 text-xs')}>
        Set
      </button>
    </form>
  )
}

function PageSettings({ spreadId, page, title }: { spreadId: string; page: Page; title: string }) {
  const images = useProjectStore((s) => s.project?.images)
  const updatePageLayout = useProjectStore((s) => s.updatePageLayout)
  const setPageRatios = useProjectStore((s) => s.setPageRatios)

  if (!images) return null

  const { arrangement, ratios } = layoutPage(page, images)
  const options = getArrangements(page.images.length)
  if (!arrangement) return null
  const width = pageWidth(page)
  const isBleed = arrangement.id === BLEED

  const shuffle = () => {
    const next = options[(options.findIndex((o) => o.id === arrangement.id) + 1) % options.length]!
    updatePageLayout(spreadId, page.id, next.id)
  }

  const fill = () =>
    setPageRatios(
      spreadId,
      page.id,
      fillRatios(arrangement.tree, ratios, width, page.gap).map((r) => `${Math.round(r * 10000) / 10000}:1`)
    )

  return (
    <section>
      <SectionTitle>{title}</SectionTitle>

      {options.length > 1 && (
        <div className="grid grid-cols-3 gap-1.5 mb-2">
          {options.map((option) => (
            <button
              key={option.id}
              onClick={() => updatePageLayout(spreadId, page.id, option.id)}
              title={option.label}
              aria-label={option.label}
              aria-pressed={arrangement.id === option.id}
              className={cn(buttonClass, 'p-1.5', arrangement.id === option.id ? activeClass : idleClass)}
            >
              {/* A true miniature: drawn with this page's own photo shapes */}
              <svg viewBox={`0 0 ${width} ${PAGE_HEIGHT}`} className="w-full">
                {option.id === BLEED ? (
                  <rect width={width} height={PAGE_HEIGHT} className="fill-muted-foreground" />
                ) : (
                  solveLayout(option.tree, ratios, width, page.gap).map((r, i) => (
                    <rect key={i} {...r} rx="40" className="fill-muted-foreground" />
                  ))
                )}
              </svg>
            </button>
          ))}
        </div>
      )}

      {page.images.length > 1 && <GapSlider spreadId={spreadId} page={page} />}

      <div className="flex gap-1.5">
        {options.length > 1 && (
          <button
            onClick={shuffle}
            className={cn(buttonClass, idleClass, 'flex-1 flex items-center justify-center gap-1.5 py-1.5 text-xs')}
          >
            <Shuffle className="w-3 h-3" />
            Shuffle
          </button>
        )}
        <button
          onClick={fill}
          disabled={isBleed}
          title="Adjust the crops so the photos cover the whole page"
          className={cn(buttonClass, idleClass, 'flex-1 flex items-center justify-center gap-1.5 py-1.5 text-xs disabled:opacity-40')}
        >
          <Maximize2 className="w-3 h-3" />
          Fill page
        </button>
      </div>

      {page.images.some((p) => p.crop.aspectRatio !== 'original') && (
        <button
          onClick={() => setPageRatios(spreadId, page.id, page.images.map(() => 'original'))}
          className="mt-2 text-xs text-muted-foreground hover:text-foreground underline"
        >
          Restore original ratios
        </button>
      )}
    </section>
  )
}

/** Where the default sits along the slider, allowing for the 16px thumb */
const DEFAULT_MARK = `calc(8px + (100% - 16px) * ${DEFAULT_GAP / MAX_GAP})`

function GapSlider({ spreadId, page }: { spreadId: string; page: Page }) {
  const setPageGap = useProjectStore((s) => s.setPageGap)
  const gap = page.gap ?? DEFAULT_GAP
  const id = `gap-${page.id}`

  return (
    <div className="my-4">
      <div className="flex items-center justify-between mb-2">
        <label htmlFor={id} className="text-xs text-muted-foreground">Spacing</label>
        <span className="text-xs tabular-nums">{gap}</span>
      </div>
      <input
        id={id}
        type="range"
        min="0"
        max={MAX_GAP}
        step="10"
        value={gap}
        onChange={(e) => setPageGap(spreadId, page.id, Number(e.target.value))}
        className="block w-full accent-foreground"
      />
      <div className="relative h-6">
        <button
          onClick={() => setPageGap(spreadId, page.id, DEFAULT_GAP)}
          disabled={gap === DEFAULT_GAP}
          title="Reset to default spacing"
          className="absolute -translate-x-1/2 flex flex-col items-center text-xs text-muted-foreground enabled:hover:text-foreground"
          style={{ left: DEFAULT_MARK }}
        >
          <span className="w-px h-1.5 bg-muted-foreground" />
          <span className="whitespace-nowrap">Default {DEFAULT_GAP}</span>
        </button>
      </div>
    </div>
  )
}
