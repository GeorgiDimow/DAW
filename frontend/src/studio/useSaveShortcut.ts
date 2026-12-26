import { useEffect, useEffectEvent } from 'react'
import { flushSync } from 'react-dom'

/** Other alphabets report their own letter, so there the position of the key counts. */
function isS(event: KeyboardEvent) {
  return /^[a-z]$/i.test(event.key) ? event.key.toLowerCase() === 's' : event.code === 'KeyS'
}

/** Calls `onSave` for Ctrl+S, or Cmd+S on a Mac, instead of saving the web page. */
export function useSaveShortcut(onSave: () => void) {
  const save = useEffectEvent(onSave)

  useEffect(() => {
    function handle(event: KeyboardEvent) {
      if (!(event.ctrlKey || event.metaKey) || event.altKey || event.shiftKey || !isS(event)) return
      event.preventDefault()
      if (event.repeat) return
      const field = document.activeElement
      if (field instanceof HTMLInputElement) {
        // The tempo applies on leaving its field, and has to be part of what is saved.
        flushSync(() => {
          field.blur()
          field.focus()
        })
      }
      save()
    }
    window.addEventListener('keydown', handle)
    return () => window.removeEventListener('keydown', handle)
  }, [])
}
