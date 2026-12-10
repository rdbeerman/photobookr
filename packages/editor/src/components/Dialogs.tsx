// Renders the dialogs requested through lib/dialogs, styled like the editor.

import { useRef } from 'react'
import * as Dialog from '@radix-ui/react-dialog'
import { cn } from '@/lib/utils'
import { settle, useDialogStore } from '@/lib/dialogs'

export function Dialogs() {
  const request = useDialogStore((s) => s.queue[0])
  const confirmButton = useRef<HTMLButtonElement>(null)
  if (!request) return null

  return (
    <Dialog.Root
      key={request.id}
      open
      onOpenChange={(open) => {
        // Escape or a click outside: an alert is acknowledged, a confirm is declined
        if (!open) settle(request, request.kind === 'alert')
      }}
    >
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-[3000] bg-black/40" />
        <Dialog.Content
          role={request.kind === 'confirm' ? 'alertdialog' : 'dialog'}
          onOpenAutoFocus={(e) => {
            // Enter confirms, like the native dialog did
            e.preventDefault()
            confirmButton.current?.focus()
          }}
          className={cn(
            'fixed left-1/2 top-1/2 z-[3001] -translate-x-1/2 -translate-y-1/2',
            'w-[calc(100vw-2rem)] max-w-sm p-5 rounded-xl',
            'bg-background text-foreground border border-border shadow-xl',
            'focus:outline-none'
          )}
        >
          <Dialog.Title className="font-medium">{request.title}</Dialog.Title>
          {request.message ? (
            <Dialog.Description className="mt-2 text-sm text-muted-foreground whitespace-pre-line break-words max-h-60 overflow-y-auto">
              {request.message}
            </Dialog.Description>
          ) : (
            <Dialog.Description className="sr-only">{request.title}</Dialog.Description>
          )}

          <div className="mt-5 flex justify-end gap-2">
            {request.kind === 'confirm' && (
              <button
                type="button"
                onClick={() => settle(request, false)}
                className={cn(
                  'px-3 py-1.5 rounded-lg text-sm',
                  'border border-border hover:bg-muted transition-colors',
                  'focus:outline-none focus-visible:ring-2 focus-visible:ring-foreground/20'
                )}
              >
                {request.cancelLabel}
              </button>
            )}
            <button
              ref={confirmButton}
              type="button"
              onClick={() => settle(request, true)}
              className={cn(
                'px-3 py-1.5 rounded-lg text-sm transition-opacity hover:opacity-90',
                'focus:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-offset-background',
                request.destructive
                  ? 'bg-red-600 text-white focus-visible:ring-red-600/40'
                  : 'bg-foreground text-background focus-visible:ring-foreground/30'
              )}
            >
              {request.confirmLabel}
            </button>
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  )
}
