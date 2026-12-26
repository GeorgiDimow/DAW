import { useEffect, useEffectEvent } from 'react'

const LEFT_BUTTON = 0
const RIGHT_BUTTON = 2
/** The same buttons in `event.buttons`, which lists every button that is down. */
const LEFT_BUTTON_DOWN = 1
const RIGHT_BUTTON_DOWN = 2
/** Smaller than a step, so none is missed between two points on a line. */
const POINT_DISTANCE = 8

type Point = { x: number; y: number }

/** One press of a mouse button, until it comes up. */
type Stroke = {
  /** What it does to the steps it passes: the left button turns them on, the right one off. */
  on: boolean
  start: HTMLElement | null
  last: Point
  /** A left press is only a click until it reaches another step. */
  dragging: boolean
}

const closest = (target: EventTarget | null, selector: string) =>
  target instanceof Element ? target.closest<HTMLElement>(selector) : null

/** Every step on the line. The mouse reports only some positions, so a fast one skips steps. */
function stepsBetween(from: Point, to: Point): HTMLElement[] {
  const steps = new Set<HTMLElement>()
  const points = Math.ceil(Math.hypot(to.x - from.x, to.y - from.y) / POINT_DISTANCE) || 1
  for (let i = 1; i <= points; i++) {
    const x = from.x + ((to.x - from.x) * i) / points
    const y = from.y + ((to.y - from.y) * i) / points
    const step = closest(document.elementFromPoint(x, y), '.step')
    if (step) steps.add(step)
  }
  return [...steps]
}

/**
 * Calls `onStep` for every step the mouse passes with a button down. A left click without
 * movement is left to the step's own click handler.
 */
export function useDrawSteps(onStep: (trackId: string, step: number, on: boolean) => void) {
  const setStep = useEffectEvent((step: HTMLElement, on: boolean) =>
    onStep(step.dataset.track!, Number(step.dataset.step), on),
  )

  useEffect(() => {
    let stroke: Stroke | null = null
    // Both stay set after the button comes up, until the next press: the browser sends the click
    // or opens the menu only then, and the pointer may have left the steps.
    let ignoreClick = false
    let blockMenu = false

    function down(event: PointerEvent) {
      stroke = null
      ignoreClick = false
      blockMenu = false
      // A finger scrolls the grid instead.
      if (event.pointerType !== 'mouse' || !closest(event.target, '.steps')) return
      if (event.button !== LEFT_BUTTON && event.button !== RIGHT_BUTTON) return

      const start = closest(event.target, '.step')
      const right = event.button === RIGHT_BUTTON
      const last = { x: event.clientX, y: event.clientY }
      stroke = { on: !right, start, last, dragging: right }
      blockMenu = right
      if (right && start) setStep(start, false)
    }

    function move(event: PointerEvent) {
      if (!stroke) return
      // Also ends a stroke whose button came up outside the window, where no event is sent.
      if (!(event.buttons & (stroke.on ? LEFT_BUTTON_DOWN : RIGHT_BUTTON_DOWN))) {
        stroke = null
        return
      }
      const next = { x: event.clientX, y: event.clientY }
      for (const step of stepsBetween(stroke.last, next)) {
        if (!stroke.dragging) {
          if (step === stroke.start) continue
          stroke.dragging = true
          ignoreClick = true
          if (stroke.start) setStep(stroke.start, true)
        }
        setStep(step, stroke.on)
      }
      stroke.last = next
    }

    function up() {
      stroke = null
    }

    function click(event: MouseEvent) {
      // Clicks from the keyboard have a detail of 0. They never belong to a drag.
      if (ignoreClick && event.detail > 0 && closest(event.target, '.step')) event.stopPropagation()
    }

    function menu(event: MouseEvent) {
      if (blockMenu || closest(event.target, '.steps')) event.preventDefault()
    }

    // On the window, so a stroke can leave the grid and come back.
    window.addEventListener('pointerdown', down)
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', up)
    window.addEventListener('pointercancel', up)
    // Before the step's own handler gets it.
    window.addEventListener('click', click, { capture: true })
    window.addEventListener('contextmenu', menu)
    return () => {
      window.removeEventListener('pointerdown', down)
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', up)
      window.removeEventListener('pointercancel', up)
      window.removeEventListener('click', click, { capture: true })
      window.removeEventListener('contextmenu', menu)
    }
  }, [])
}
