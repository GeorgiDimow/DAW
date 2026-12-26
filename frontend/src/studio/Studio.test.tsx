import { act, fireEvent, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'

import type { AudioEngine } from '../audio/engine'
import { createProject, type Project } from '../domain/project'
import { fakeDrafts, fakeRepository } from '../test/fakes'
import { Studio } from './Studio'

function fakeEngine() {
  let project: Project | undefined
  return {
    start: vi.fn(async () => {}),
    pause: vi.fn(),
    stop: vi.fn(),
    setProject: vi.fn((next: Project) => {
      project = next
    }),
    currentStep: vi.fn<() => number | null>(() => null),
    dispose: vi.fn(),
    track: (id: string) => project!.tracks.find((track) => track.id === id)!,
    tempo: () => project!.tempo,
  } satisfies AudioEngine & Record<string, unknown>
}

function renderStudio(engine = fakeEngine()) {
  const createEngine = vi.fn(() => engine)
  const view = render(
    <Studio
      createEngine={createEngine}
      saved={{ id: 1, name: 'My beat', project: createProject(), revision: 1 }}
      repository={fakeRepository()}
      drafts={fakeDrafts()}
      onSignedOut={vi.fn()}
      onMoved={vi.fn()}
    />,
  )
  return { engine, createEngine, user: userEvent.setup(), ...view }
}

const button = (name: string) => screen.getByRole('button', { name })
const pressed = (name: string) => button(name).getAttribute('aria-pressed')

/** jsdom has no layout, so this places step n of the track in row r at (n * 10, r * 10). */
function layOutSteps() {
  const tracks = ['kick', 'snare', 'hihat', 'clap']
  document.elementFromPoint = (x, y) =>
    document.querySelector(
      `[data-track="${tracks[Math.round(y / 10)]}"][data-step="${Math.round(x / 10) - 1}"]`,
    )
}
const at = (step: number, row = 0) => ({ clientX: step * 10, clientY: row * 10 })
const LEFT = { pointerType: 'mouse', button: 0, buttons: 1 }
const RIGHT = { pointerType: 'mouse', button: 2, buttons: 2 }
/** The steps of a track that are on, counted from 1. */
const stepsOn = (track: string) =>
  Array.from({ length: 16 }, (_, i) => i + 1).filter(
    (step) => pressed(`${track} step ${step}`) === 'true',
  )

afterEach(() => {
  vi.useRealTimers()
  Reflect.deleteProperty(document, 'elementFromPoint')
})

describe('Studio', () => {
  it('creates the engine on the first Play and keeps it', async () => {
    const { engine, createEngine, user } = renderStudio()
    expect(createEngine).not.toHaveBeenCalled()

    await user.click(button('Play'))
    expect(engine.start).toHaveBeenCalledTimes(1)
    expect(engine.track('kick').steps[0]).toBe(true)

    await user.click(button('Stop'))
    expect(engine.stop).toHaveBeenCalledTimes(1)

    await user.click(button('Play'))
    expect(createEngine).toHaveBeenCalledTimes(1)
  })

  it('sends every edit to the engine while playing', async () => {
    const { engine, user } = renderStudio()
    await user.click(button('Play'))

    await user.click(button('Kick step 2'))
    expect(pressed('Kick step 2')).toBe('true')
    expect(engine.track('kick').steps[1]).toBe(true)

    await user.click(button('Mute Snare'))
    expect(pressed('Mute Snare')).toBe('true')
    expect(engine.track('snare').muted).toBe(true)

    fireEvent.change(screen.getByLabelText('Clap volume'), { target: { value: '-12' } })
    expect(engine.track('clap').volume).toBe(-12)
    expect(screen.getByText('-12 dB')).toBeTruthy()
    fireEvent.change(screen.getByLabelText('Clap volume'), { target: { value: '-40' } })
    expect(screen.getByText('Off')).toBeTruthy()

    await user.click(button('Clear'))
    expect(pressed('Kick step 1')).toBe('false')
    expect(engine.track('kick').steps).not.toContain(true)
  })

  it('plays edits made before the first Play', async () => {
    const { engine, user } = renderStudio()
    await user.click(button('Kick step 2'))
    await user.click(button('Play'))
    expect(engine.track('kick').steps[1]).toBe(true)
  })

  it('applies the tempo on Enter or on leaving the field, within the limits', async () => {
    const { engine, user } = renderStudio()
    await user.click(button('Play'))
    const tempo = screen.getByLabelText<HTMLInputElement>('Tempo')

    await user.clear(tempo)
    await user.type(tempo, '90')
    expect(engine.tempo()).toBe(120)
    await user.keyboard('{Enter}')
    expect(engine.tempo()).toBe(90)

    await user.clear(tempo)
    await user.type(tempo, '999')
    await user.tab()
    expect(engine.tempo()).toBe(200)
    expect(tempo.value).toBe('200')

    await user.clear(tempo)
    await user.tab()
    expect(tempo.value).toBe('200')
  })

  it('highlights the step being heard until it stops', () => {
    vi.useFakeTimers()
    const { engine } = renderStudio()
    engine.currentStep.mockReturnValue(4)
    fireEvent.click(button('Play'))
    act(() => vi.advanceTimersByTime(100))
    expect(button('Kick step 5').dataset.current).toBe('true')
    expect(button('Kick step 4').dataset.current).toBe('false')

    fireEvent.click(button('Stop'))
    act(() => vi.advanceTimersByTime(100))
    expect(button('Kick step 5').dataset.current).toBe('false')
  })

  it('pauses and keeps the highlight', () => {
    vi.useFakeTimers()
    const { engine } = renderStudio()
    engine.currentStep.mockReturnValue(4)
    fireEvent.click(button('Play'))
    act(() => vi.advanceTimersByTime(100))

    fireEvent.click(button('Pause'))
    act(() => vi.advanceTimersByTime(100))
    expect(engine.pause).toHaveBeenCalledTimes(1)
    expect(engine.stop).not.toHaveBeenCalled()
    expect(button('Kick step 5').dataset.current).toBe('true')
    expect(button('Play')).toBeTruthy()

    fireEvent.click(button('Stop'))
    expect(button('Kick step 5').dataset.current).toBe('false')
  })

  it('plays and pauses with the space bar, without pressing the focused button', async () => {
    const { engine, user } = renderStudio()
    await user.click(button('Kick step 2'))

    await user.keyboard(' ')
    expect(engine.start).toHaveBeenCalledTimes(1)
    await user.keyboard(' ')
    expect(engine.pause).toHaveBeenCalledTimes(1)
    expect(pressed('Kick step 2')).toBe('true')

    await user.keyboard('{Enter}')
    expect(pressed('Kick step 2')).toBe('false')

    await user.click(screen.getByLabelText('Tempo'))
    await user.keyboard(' ')
    expect(engine.start).toHaveBeenCalledTimes(2)
  })

  it('types a space in the name instead of playing', async () => {
    const { engine, user } = renderStudio()
    await user.type(screen.getByLabelText('Project name'), ' two')
    expect(screen.getByLabelText<HTMLInputElement>('Project name').value).toBe('My beat two')
    expect(engine.start).not.toHaveBeenCalled()
  })

  it('counts holding the space bar down as one press', async () => {
    const { engine, user } = renderStudio()
    await user.keyboard('{ >5/}')
    expect(engine.start).toHaveBeenCalledTimes(1)
    expect(engine.pause).not.toHaveBeenCalled()
  })

  it('turns on every step the left button passes, across tracks', () => {
    layOutSteps()
    renderStudio()
    // One fast movement along the kick, starting on a step that is on, then down to the snare.
    fireEvent.pointerDown(button('Kick step 1'), { ...LEFT, ...at(1) })
    fireEvent.pointerMove(window, { ...LEFT, ...at(6) })
    fireEvent.pointerMove(window, { ...LEFT, ...at(6, 1) })
    fireEvent.pointerUp(window, { ...LEFT, buttons: 0, ...at(6, 1) })
    fireEvent.pointerMove(window, { pointerType: 'mouse', ...at(8, 1) })

    expect(stepsOn('Kick')).toEqual([1, 2, 3, 4, 5, 6, 9, 13])
    expect(stepsOn('Snare')).toEqual([5, 6, 13])
  })

  it('turns off every step the right button passes', () => {
    layOutSteps()
    renderStudio()
    fireEvent.pointerDown(button('Kick step 1'), { ...RIGHT, ...at(1) })
    expect(stepsOn('Kick')).toEqual([5, 9, 13])
    fireEvent.pointerMove(window, { ...RIGHT, ...at(10) })
    expect(stepsOn('Kick')).toEqual([13])
  })

  it('switches a step once for a click, also when the mouse moves a little', () => {
    layOutSteps()
    renderStudio()
    for (const expected of [
      [1, 2, 5, 9, 13],
      [1, 5, 9, 13],
    ]) {
      fireEvent.pointerDown(button('Kick step 2'), { ...LEFT, ...at(2) })
      fireEvent.pointerMove(window, { ...LEFT, clientX: 22, clientY: 1 })
      fireEvent.pointerUp(window, { ...LEFT, buttons: 0 })
      fireEvent.click(button('Kick step 2'), { detail: 1 })
      expect(stepsOn('Kick')).toEqual(expected)
    }
  })

  it('keeps the first step on when a drag ends where it began', () => {
    layOutSteps()
    renderStudio()
    fireEvent.pointerDown(button('Kick step 2'), { ...LEFT, ...at(2) })
    fireEvent.pointerMove(window, { ...LEFT, ...at(3) })
    fireEvent.pointerMove(window, { ...LEFT, ...at(2) })
    fireEvent.pointerUp(window, { ...LEFT, buttons: 0 })
    fireEvent.click(button('Kick step 2'), { detail: 1 })
    expect(stepsOn('Kick')).toEqual([1, 2, 3, 5, 9, 13])

    // Enter still works right after a drag.
    fireEvent.click(button('Kick step 2'), { detail: 0 })
    expect(stepsOn('Kick')).toEqual([1, 3, 5, 9, 13])
  })

  it('does not draw with a finger, which scrolls the grid', () => {
    layOutSteps()
    renderStudio()
    fireEvent.pointerDown(button('Kick step 2'), { ...LEFT, pointerType: 'touch', ...at(2) })
    fireEvent.pointerMove(window, { ...LEFT, pointerType: 'touch', ...at(4) })
    expect(stepsOn('Kick')).toEqual([1, 5, 9, 13])
  })

  it('stops drawing when the button came up outside the window', () => {
    layOutSteps()
    renderStudio()
    fireEvent.pointerDown(button('Kick step 2'), { ...LEFT, ...at(2) })
    fireEvent.pointerMove(window, { ...LEFT, ...at(3) })
    fireEvent.pointerMove(window, { ...LEFT, buttons: 0, ...at(4) })
    fireEvent.pointerMove(window, { ...LEFT, ...at(6) })
    expect(stepsOn('Kick')).toEqual([1, 2, 3, 5, 9, 13])
  })

  it('keeps the menu closed over the steps and after drawing, but not elsewhere', () => {
    layOutSteps()
    renderStudio()
    // fireEvent returns false when the default action, here the menu, was prevented.
    expect(fireEvent.contextMenu(button('Play'))).toBe(true)
    expect(fireEvent.contextMenu(button('Kick step 1'))).toBe(false)

    fireEvent.pointerDown(button('Kick step 1'), { ...RIGHT, ...at(1) })
    fireEvent.pointerUp(window, { button: 2 })
    expect(fireEvent.contextMenu(button('Play'))).toBe(false)

    fireEvent.pointerDown(button('Play'), RIGHT)
    expect(fireEvent.contextMenu(button('Play'))).toBe(true)
  })

  it('says so when audio cannot start, and can try again', async () => {
    const { engine, user } = renderStudio()
    engine.start.mockRejectedValueOnce(new Error('no audio device'))
    await user.click(button('Play'))
    expect((await screen.findByRole('alert')).textContent).toContain('could not start audio')

    await user.click(button('Kick step 2'))
    expect(pressed('Kick step 2')).toBe('true')

    await user.click(button('Play'))
    expect(button('Pause')).toBeTruthy()
    expect(screen.queryByRole('alert')).toBeNull()
  })

  it('releases the engine on leaving the page', async () => {
    const { engine, user, unmount } = renderStudio()
    await user.click(button('Play'))
    unmount()
    expect(engine.dispose).toHaveBeenCalledTimes(1)
  })
})
