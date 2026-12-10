import type { ReactNode } from 'react'
import { PAGE_HEIGHT, PAGE_WIDTH } from '@/lib/layout'
import type { ProjectMeta } from '@/types'

/**
 * The book's first page: title and subtitle, with an optional photo above them.
 * It scales with its parent's width unless `fullScreen`. Styles are in
 * index.css; the exported viewer (lib/viewer.ts) has the same ones.
 */
export function TitlePage({
  meta,
  photo,
  fullScreen,
}: {
  meta: ProjectMeta
  photo?: ReactNode
  fullScreen?: boolean
}) {
  return (
    <div className="w-full h-full" style={{ containerType: 'inline-size' }}>
      <div className={fullScreen ? 'title-page title-page-full' : 'title-page'}>
        {photo && (
          <div className="title-photo" style={{ aspectRatio: PAGE_WIDTH / PAGE_HEIGHT }}>
            {photo}
          </div>
        )}
        {meta.title && <h1>{meta.title}</h1>}
        {meta.subtitle && <p className="title-subtitle">{meta.subtitle}</p>}
        {meta.authors && <p className="title-subtitle title-authors">{meta.authors}</p>}
        {meta.scrollHint !== false && <div className="title-hint">Scroll to explore</div>}
      </div>
    </div>
  )
}
