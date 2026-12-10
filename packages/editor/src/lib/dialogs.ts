// In-app replacements for window.alert and window.confirm. Call showAlert /
// showConfirm from anywhere; <Dialogs /> (mounted once in App) renders them
// one at a time, in the order requested.

import { create } from 'zustand'

export interface DialogRequest {
  id: number
  kind: 'alert' | 'confirm'
  title: string
  message?: string
  confirmLabel: string
  cancelLabel: string
  destructive: boolean
  resolve: (ok: boolean) => void
}

interface DialogOptions {
  title: string
  message?: string
  confirmLabel?: string
  cancelLabel?: string
  /** Paint the confirm button red, for deleting or discarding things. */
  destructive?: boolean
}

export const useDialogStore = create<{ queue: DialogRequest[] }>(() => ({ queue: [] }))

let nextId = 0

function enqueue(kind: DialogRequest['kind'], options: DialogOptions): Promise<boolean> {
  return new Promise((resolve) => {
    const request: DialogRequest = {
      id: nextId++,
      kind,
      title: options.title,
      message: options.message,
      confirmLabel: options.confirmLabel ?? 'OK',
      cancelLabel: options.cancelLabel ?? 'Cancel',
      destructive: options.destructive ?? false,
      resolve,
    }
    useDialogStore.setState((s) => ({ queue: [...s.queue, request] }))
  })
}

export function showAlert(options: DialogOptions): Promise<void> {
  return enqueue('alert', options).then(() => undefined)
}

export function showConfirm(options: DialogOptions): Promise<boolean> {
  return enqueue('confirm', options)
}

/** Shared by the library's trash button and the Delete key. */
export function confirmRemovePhoto(): Promise<boolean> {
  return showConfirm({
    title: 'Remove this photo?',
    message: 'It will also be taken off any pages it is on.',
    confirmLabel: 'Remove',
    destructive: true,
  })
}

/** True while a dialog is on screen, so global shortcuts can stand aside. */
export function isDialogOpen(): boolean {
  return useDialogStore.getState().queue.length > 0
}

export function settle(request: DialogRequest, ok: boolean) {
  useDialogStore.setState((s) => ({ queue: s.queue.filter((r) => r.id !== request.id) }))
  request.resolve(ok)
}
