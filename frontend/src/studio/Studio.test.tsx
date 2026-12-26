import { act, fireEvent, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'

import type { AudioEngine } from '../audio/engine'
import type { Project } from '../domain/project'
import { Studio } from './Studio'

function fakeEngine() {
  let project: Project | undefined
  return {
    start: vi.fn(async () => {}),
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
  const view = render(<Studio createEngine={createEngine} />)
  return { engine, createEngine, user: userEvent.setup(), ...view }
}

const button = (name: string) => screen.getByRole('button', { name })
const pressed = (name: string) => button(name).getAttribute('aria-pressed')

afterEach(() => vi.useRealTimers())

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

    fireEvent.change(screen.getByLabelText('Clap volume'), { target: { value: '0.25' } })
    expect(engine.track('clap').volume).toBe(0.25)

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

  it('says so when audio cannot start, and can try again', async () => {
    const { engine, user } = renderStudio()
    engine.start.mockRejectedValueOnce(new Error('no audio device'))
    await user.click(button('Play'))
    expect((await screen.findByRole('alert')).textContent).toContain('could not start audio')

    await user.click(button('Kick step 2'))
    expect(pressed('Kick step 2')).toBe('true')

    await user.click(button('Play'))
    expect(button('Stop')).toBeTruthy()
    expect(screen.queryByRole('alert')).toBeNull()
  })

  it('releases the engine on leaving the page', async () => {
    const { engine, user, unmount } = renderStudio()
    await user.click(button('Play'))
    unmount()
    expect(engine.dispose).toHaveBeenCalledTimes(1)
  })
})
