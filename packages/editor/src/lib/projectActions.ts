// Save, open and new, shared by the header, the welcome screen and shortcuts.

import { useProjectStore } from '@/store'
import { PROJECT_EXTENSION, createProjectFile, readProjectFile } from './projectFile'
import { downloadBlob, slugify } from './utils'
import { showAlert, showConfirm } from '@/lib/dialogs'

export async function saveProjectToFile() {
  const project = useProjectStore.getState().project
  if (!project) return
  try {
    downloadBlob(await createProjectFile(project), slugify(project.meta.title) + PROJECT_EXTENSION)
    useProjectStore.getState().markSaved(project.updatedAt)
  } catch (error) {
    console.error('Save failed:', error)
    showAlert({
      title: 'Could not save the project',
      message: error instanceof Error ? error.message : undefined,
    })
  }
}

/** The browser holds one book at a time, so replacing it needs a confirmation. */
export async function confirmDiscard(): Promise<boolean> {
  const { project, savedAt } = useProjectStore.getState()
  if (!project || project.updatedAt === savedAt) return true
  return showConfirm({
    title: 'Discard unsaved changes?',
    message: `"${project.meta.title}" has changes that aren't saved to a file.`,
    confirmLabel: 'Discard',
    destructive: true,
  })
}

export async function openProjectFile(file: File) {
  try {
    const project = await readProjectFile(file)
    useProjectStore.getState().loadProject(project)
  } catch (error) {
    console.error('Open failed:', error)
    showAlert({
      title: 'Could not open the project',
      message: error instanceof Error ? error.message : undefined,
    })
  }
}
