import { useEffect, useEffectEvent } from 'react'

/**
 * Calls `onPress` for the space bar, wherever the focus is. The focused button does not get the
 * key: after clicking a step, the space bar would otherwise switch that step again. Only a text
 * field does, because a name can contain spaces.
 */
export function useSpaceBar(onPress: () => void) {
  const press = useEffectEvent(onPress)

  useEffect(() => {
    function handle(event: KeyboardEvent) {
      if (event.key !== ' ' || event.ctrlKey || event.altKey || event.metaKey) return
      if (event.target instanceof HTMLInputElement && event.target.type === 'text') return
      event.preventDefault()
      if (event.type === 'keydown' && !event.repeat) press()
    }
    window.addEventListener('keydown', handle)
    // Some browsers press the button when the key comes up, not when it goes down.
    window.addEventListener('keyup', handle)
    return () => {
      window.removeEventListener('keydown', handle)
      window.removeEventListener('keyup', handle)
    }
  }, [])
}
