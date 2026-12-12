// Books live in this browser: the open one is saved as it changes, and every
// book is kept on the shelf shown on the welcome screen. Project files are
// only for backups and for moving a book to another computer.

import { useProjectStore } from '@/store'
import { storage } from './storage'
import { PROJECT_EXTENSION, createProjectFile, readProjectFile } from './projectFile'
import { downloadBlob, generateId, slugify } from './utils'
import { showAlert } from '@/lib/dialogs'
import type { Project } from '@/types'

const AUTOSAVE_DELAY = 500

let unsaved: Project | null = null
let timer: ReturnType<typeof setTimeout> | undefined

function saveNow(): Promise<void> {
  clearTimeout(timer)
  const project = unsaved
  unsaved = null
  return project ? storage.saveProject(project) : Promise.resolve()
}

/** Keeps the shelf copy of the open book up to date. Call once at startup. */
export function startAutosave() {
  const store = useProjectStore
  const openAtStart = store.getState().project

  // The open book is restored from localStorage and may be newer than its
  // shelf copy, or missing from the shelf if it predates it
  const ready = openAtStart ? storage.saveProject(openAtStart) : Promise.resolve()
  ready
    .then(() => storage.deleteUnusedImages(openAtStart, store.getState().project))
    .catch((error) => console.error('Storage cleanup failed:', error))

  store.subscribe((state, previous) => {
    if (!state.project || state.project === previous.project) return
    unsaved = state.project
    clearTimeout(timer)
    timer = setTimeout(() => {
      saveNow().catch((error) => console.error('Autosave failed:', error))
    }, AUTOSAVE_DELAY)
  })
  window.addEventListener('pagehide', () => void saveNow())
}

/** ⌘S has nothing to do, so the header just confirms that work is saved. */
export const SAVE_SHORTCUT_EVENT = 'photobookr:save-shortcut'

/** Asks the browser not to clear stored books when it runs low on space. */
function requestPersistentStorage() {
  navigator.storage?.persist?.().catch(() => {})
}

export function createBook(title: string) {
  useProjectStore.getState().createProject({ title })
  requestPersistentStorage()
}

export async function openBook(id: string) {
  const project = await storage.loadProject(id).catch(() => null)
  if (!project) {
    showAlert({ title: 'Could not open this book', message: 'It is missing from this browser’s storage.' })
    return
  }
  useProjectStore.getState().loadProject(project)
  requestPersistentStorage()
}

/** Back to the shelf. The book is saved first, so nothing is lost. */
export async function closeBook() {
  const { project, closeProject } = useProjectStore.getState()
  try {
    if (project) {
      unsaved = project
      await saveNow()
    }
    closeProject()
  } catch (error) {
    console.error('Save failed:', error)
    showAlert({
      title: 'Could not save the book',
      message: 'The browser refused to store it, perhaps because the disk is full. Download a backup before closing.',
    })
  }
}

export async function deleteBook(id: string) {
  await storage.deleteProject(id)
}

export async function downloadBackup() {
  const project = useProjectStore.getState().project
  if (!project) return
  try {
    downloadBlob(await createProjectFile(project), slugify(project.meta.title) + PROJECT_EXTENSION)
  } catch (error) {
    console.error('Backup failed:', error)
    showAlert({
      title: 'Could not create the backup',
      message: error instanceof Error ? error.message : undefined,
    })
  }
}

/** Adds a book from a backup file to the shelf and opens it. */
export async function openProjectFile(file: File) {
  try {
    const project = await readProjectFile(file)
    // Opening a backup of a book that is still here adds a copy, rather than
    // overwriting what may be newer work
    if (await storage.loadProject(project.id)) project.id = generateId()
    await storage.saveProject(project)
    useProjectStore.getState().loadProject(project)
    requestPersistentStorage()
  } catch (error) {
    console.error('Open failed:', error)
    showAlert({
      title: 'Could not open the backup',
      message: error instanceof Error ? error.message : undefined,
    })
  }
}
