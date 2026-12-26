import { useEffect, useEffectEvent } from 'react'

const RIGHT_BUTTON = 2
/** The same button in `event.buttons`, which lists every button that is down. */
const RIGHT_BUTTON_DOWN = 2
/** Smaller than a step, so none is missed between two points on a line. */
const POINT_DISTANCE = 8

type Point = { x: number; y: number }

const isOverSteps = (target: EventTarget | null) =>
  target instanceof Element && target.closest('.steps') !== null

/** Calls `onStep` for every step the pointer passes while the right mouse button is down. */
export function useDrawSteps(onStep: (trackId: string, step: number) => void) {
  const draw = useEffectEvent((from: Point, to: Point) => {
    // The mouse reports only some positions, so a fast movement needs the line between them.
    const points = Math.ceil(Math.hypot(to.x - from.x, to.y - from.y) / POINT_DISTANCE) || 1
    for (let i = 1; i <= points; i++) {
      const x = from.x + ((to.x - from.x) * i) / points
      const y = from.y + ((to.y - from.y) * i) / points
      const step = document.elementFromPoint(x, y)?.closest<HTMLElement>('.step')
      if (step) onStep(step.dataset.track!, Number(step.dataset.step))
    }
  })

  useEffect(() => {
    let last: Point | null = null
    let blockMenu = false

    function down(event: PointerEvent) {
      const starts = event.button === RIGHT_BUTTON && isOverSteps(event.target)
      last = starts ? { x: event.clientX, y: event.clientY } : null
      // Until the next press, because some browsers open the menu only when the button comes up,
      // and by then the pointer may have left the steps.
      blockMenu = starts
      if (last) draw(last, last)
    }

    function move(event: PointerEvent) {
      if (!last) return
      // Also ends a movement whose button came up outside the window, where no event is sent.
      if (!(event.buttons & RIGHT_BUTTON_DOWN)) {
        last = null
        return
      }
      const next = { x: event.clientX, y: event.clientY }
      draw(last, next)
      last = next
    }

    function up() {
      last = null
    }

    function menu(event: MouseEvent) {
      if (blockMenu || isOverSteps(event.target)) event.preventDefault()
    }

    // On the window, so a movement can leave the grid and come back.
    window.addEventListener('pointerdown', down)
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', up)
    window.addEventListener('pointercancel', up)
    window.addEventListener('contextmenu', menu)
    return () => {
      window.removeEventListener('pointerdown', down)
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', up)
      window.removeEventListener('pointercancel', up)
      window.removeEventListener('contextmenu', menu)
    }
  }, [])
}
