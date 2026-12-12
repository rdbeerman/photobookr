// A .photobookr file is a ZIP with the project description and every photo, so
// a book can be backed up or moved to another computer.

import { storage } from './storage'
import { generateId } from './utils'
import { MAX_GAP } from './layout'
import type { ImageAsset, ImageVariant, MusicAsset, Page, Project, Spread } from '@/types'

export const PROJECT_EXTENSION = '.photobookr'

const FOLDERS: Record<ImageVariant, string> = {
  original: 'originals',
  optimized: 'optimized',
  thumbnail: 'thumbnails',
}
const VARIANTS = Object.keys(FOLDERS) as ImageVariant[]
const MUSIC_FOLDER = 'music'

export async function createProjectFile(project: Project): Promise<Blob> {
  const JSZip = (await import('jszip')).default
  const zip = new JSZip()
  zip.file('project.json', JSON.stringify(project, null, 2))

  for (const id of Object.keys(project.images)) {
    for (const variant of VARIANTS) {
      const blob = await storage.getImageBlob(id, variant)
      if (!blob) throw new Error(`A photo is missing from storage: ${project.images[id]!.filename}`)
      zip.file(`${FOLDERS[variant]}/${id}`, blob)
    }
  }
  if (project.music) {
    const blob = await storage.getMusicBlob(project.music.id)
    if (!blob) throw new Error(`The music is missing from storage: ${project.music.filename}`)
    zip.file(`${MUSIC_FOLDER}/${project.music.id}`, blob)
  }
  // Photos are already compressed
  return zip.generateAsync({ type: 'blob', compression: 'STORE' })
}

/** Reads a project file and puts its photos into storage. */
export async function readProjectFile(file: Blob): Promise<Project> {
  const JSZip = (await import('jszip')).default
  const zip = await JSZip.loadAsync(file).catch(() => {
    throw new Error('This is not a Photobookr project file.')
  })
  const json = await zip.file('project.json')?.async('string')
  if (!json) throw new Error('This is not a Photobookr project file.')
  const project = parseProject(JSON.parse(json))

  if (project.music) {
    const entry = zip.file(`${MUSIC_FOLDER}/${project.music.id}`)
    if (entry) {
      const blob = new Blob([await entry.async('arraybuffer')], { type: project.music.type })
      await storage.putMusicBlob(project.music.id, blob)
    } else {
      // The book still opens without its music
      project.music = undefined
    }
  }

  for (const asset of Object.values(project.images)) {
    for (const variant of VARIANTS) {
      const entry = zip.file(`${FOLDERS[variant]}/${asset.id}`)
      if (!entry) throw new Error(`The file is missing a photo: ${asset.filename}`)
      const type = variant === 'original' ? asset.type : 'image/jpeg'
      await storage.putImageBlob(asset.id, variant, new Blob([await entry.async('arraybuffer')], { type }))
    }
  }
  return project
}

// A project file may come from anyone, and its values end up in the exported
// HTML. So the project is rebuilt field by field, accepting only expected values.

type Json = Record<string, unknown>

const object = (v: unknown): Json => (v && typeof v === 'object' ? (v as Json) : {})
const list = (v: unknown): unknown[] => (Array.isArray(v) ? v : [])
const text = (v: unknown, fallback = '') => (typeof v === 'string' ? v.slice(0, 500) : fallback)
const num = (v: unknown, fallback: number) =>
  typeof v === 'number' && Number.isFinite(v) ? v : fallback
const match = (v: unknown, pattern: RegExp, fallback: string) =>
  typeof v === 'string' && pattern.test(v) ? v : fallback
const oneOf = <T extends string>(v: unknown, options: readonly T[], fallback: T): T =>
  options.includes(v as T) ? (v as T) : fallback

const ID = /^[a-z0-9]{1,40}$/i
const COLOR = /^#[0-9a-f]{3,8}$/i

function parseProject(input: unknown): Project {
  const data = object(input)
  if (data.version !== '1.0' || !Array.isArray(data.spreads)) {
    throw new Error('This project file is damaged or from an unsupported version.')
  }

  const images: Record<string, ImageAsset> = {}
  for (const [key, value] of Object.entries(object(data.images))) {
    const v = object(value)
    if (!ID.test(key)) continue
    images[key] = {
      id: key,
      filename: text(v.filename, key),
      width: Math.max(1, num(v.width, 1)),
      height: Math.max(1, num(v.height, 1)),
      size: num(v.size, 0),
      type: match(v.type, /^image\/[\w.+-]+$/, 'image/jpeg'),
      hash: match(v.hash, /^[0-9a-f]+$/, '') || undefined,
      takenAt: match(v.takenAt, /^[\d: ]{19}$/, '') || undefined,
    }
  }

  const page = (input: unknown): Page => {
    const p = object(input)
    return {
      id: match(p.id, ID, generateId()),
      type: oneOf(p.type, ['fullcover', 'emptypage', 'normalpage', 'widepage'], 'normalpage'),
      layout: match(p.layout, /^[a-z-]{1,20}$/, 'auto'),
      gap:
        typeof p.gap === 'number' && Number.isFinite(p.gap)
          ? Math.max(0, Math.min(MAX_GAP, p.gap))
          : undefined,
      images: list(p.images).flatMap((input) => {
        const i = object(input)
        const crop = object(i.crop)
        const imageId = text(i.imageId)
        if (!Object.hasOwn(images, imageId)) return []
        const [x = 50, y = 50] = text(crop.position)
          .split(' ')
          .map((v) => parseFloat(v))
          .map((v) => (Number.isFinite(v) ? Math.max(0, Math.min(100, v)) : 50))
        return [
          {
            id: match(i.id, ID, generateId()),
            imageId,
            crop: {
              aspectRatio: match(crop.aspectRatio, /^\d+(\.\d+)?:\d+(\.\d+)?$/, 'original'),
              position: `${x}% ${y}%`,
              zoom: Math.max(1, Math.min(3, num(crop.zoom, 1))),
            },
          },
        ]
      }),
    }
  }

  const spreads: Spread[] = data.spreads.map((input) => {
    const s = object(input)
    const pages = list(s.pages).slice(0, 2).map(page)
    return {
      id: match(s.id, ID, generateId()),
      type: oneOf(s.type, ['cover', 'spread', 'back'], 'spread'),
      pages: pages.length ? pages : [page({})],
    }
  })
  if (spreads.length === 0) throw new Error('This project file has no pages.')

  const musicData = object(data.music)
  const music: MusicAsset | undefined = ID.test(text(musicData.id))
    ? {
        id: text(musicData.id),
        filename: text(musicData.filename, 'Music'),
        size: num(musicData.size, 0),
        type: match(musicData.type, /^audio\/[\w.+-]+$/, 'audio/mpeg'),
      }
    : undefined

  const meta = object(data.meta)
  const theme = object(data.theme)
  const now = new Date().toISOString()
  return {
    id: match(data.id, ID, generateId()),
    version: '1.0',
    meta: {
      title: text(meta.title, 'Untitled'),
      subtitle: text(meta.subtitle) || undefined,
      authors: text(meta.authors) || undefined,
      scrollHint: meta.scrollHint === false ? false : undefined,
      endPage: meta.endPage === false ? false : undefined,
    },
    theme: {
      background: match(theme.background, COLOR, '#ffffff'),
      foreground: match(theme.foreground, COLOR, '#000000'),
      fontFamily: match(theme.fontFamily, /^[\w ,-]{1,100}$/, 'system-ui'),
      fontWeight: num(theme.fontWeight, 300),
    },
    spreads,
    images,
    music,
    createdAt: text(data.createdAt, now),
    updatedAt: text(data.updatedAt, now),
  }
}
