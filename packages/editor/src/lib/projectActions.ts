// Save, open and new, shared by the header, the welcome screen and shortcuts.

import { useProjectStore } from '@/store'
import { PROJECT_EXTENSION, createProjectFile, readProjectFile } from './projectFile'
import { downloadBlob, slugify } from './utils'

export async function saveProjectToFile() {
  const project = useProjectStore.getState().project
  if (!project) return
  try {
    downloadBlob(await createProjectFile(project), slugify(project.meta.title) + PROJECT_EXTENSION)
    useProjectStore.getState().markSaved(project.updatedAt)
  } catch (error) {
    console.error('Save failed:', error)
    alert(`Could not save the project. ${error instanceof Error ? error.message : ''}`)
  }
}

/** The browser holds one book at a time, so replacing it needs a confirmation. */
export function confirmDiscard(): boolean {
  const { project, savedAt } = useProjectStore.getState()
  if (!project || project.updatedAt === savedAt) return true
  return confirm(
    `"${project.meta.title}" has changes that aren't saved to a file. Discard them?`
  )
}

export async function openProjectFile(file: File) {
  try {
    const project = await readProjectFile(file)
    useProjectStore.getState().loadProject(project)
  } catch (error) {
    console.error('Open failed:', error)
    alert(`Could not open the project. ${error instanceof Error ? error.message : ''}`)
  }
}
