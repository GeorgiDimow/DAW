import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { stepSeconds } from '../domain/project'
import { Scheduler } from './scheduler'

/** The time from start() to the first step. */
const START = 0.05

let tempo: number
/** Where the audio clock is ahead of the timers, as when the computer was busy. */
let lag: number
let played: { step: number; time: number; calledAt: number }[]
let scheduler: Scheduler

const now = () => performance.now() / 1000 + lag

beforeEach(() => {
  vi.useFakeTimers()
  vi.setSystemTime(0)
  tempo = 120
  lag = -performance.now() / 1000
  played = []
  scheduler = new Scheduler({
    now,
    stepSeconds: () => stepSeconds(tempo),
    onStep: (step, time) => played.push({ step, time, calledAt: now() }),
  })
})

afterEach(() => {
  scheduler.stop()
  vi.useRealTimers()
})

function expectTimes(actual: { time: number }[], expected: number[]) {
  expect(actual).toHaveLength(expected.length)
  actual.forEach(({ time }, i) => expect(time).toBeCloseTo(expected[i], 9))
}

describe('Scheduler', () => {
  it('plays every step once, evenly spaced, and starts over after the last', () => {
    scheduler.start()
    vi.advanceTimersByTime(4000) // two bars at 120 beats per minute

    expect(played.slice(0, 32).map(({ step }) => step)).toEqual(
      Array.from({ length: 32 }, (_, i) => i % 16),
    )
    expectTimes(
      played.slice(0, 32),
      Array.from({ length: 32 }, (_, i) => START + i * 0.125),
    )
  })

  it.each([60, 120, 200])('hands steps over early, but not by much, at tempo %d', (bpm) => {
    tempo = bpm
    scheduler.start()
    vi.advanceTimersByTime(5000)

    for (const { time, calledAt } of played) {
      expect(time - calledAt).toBeGreaterThan(0)
      expect(time - calledAt).toBeLessThanOrEqual(0.1)
    }
  })

  it('follows a tempo change while playing', () => {
    scheduler.start()
    vi.advanceTimersByTime(1000)
    const before = played.length
    tempo = 60
    vi.advanceTimersByTime(2000)

    // The time of the next step was already set. The new spacing starts after it.
    const after = played.slice(before)
    expect(after[0].time - played[before - 1].time).toBeCloseTo(0.125, 9)
    for (let i = 1; i < after.length; i++) {
      expect(after[i].time - after[i - 1].time).toBeCloseTo(0.25, 9)
    }
    expect(after[0].step).toBe((played[before - 1].step + 1) % 16)
  })

  it('skips the steps it missed and stays in time', () => {
    scheduler.start()
    vi.advanceTimersByTime(500)
    const before = played.length
    lag += 1 // nothing woke the scheduler for a second
    vi.advanceTimersByTime(500)

    const after = played.slice(before)
    expect(after.length).toBeGreaterThan(0)
    for (const { step, time, calledAt } of after) {
      expect(time).toBeGreaterThanOrEqual(calledAt)
      // Still on the grid that began at the start, with the right step for that moment.
      const position = (time - START) / 0.125
      expect(position).toBeCloseTo(Math.round(position), 6)
      expect(step).toBe(Math.round(position) % 16)
    }
  })

  it('plays nothing after stop, and starts again from the first step', () => {
    scheduler.start()
    vi.advanceTimersByTime(500)
    scheduler.stop()
    const count = played.length
    vi.advanceTimersByTime(1000)
    expect(played).toHaveLength(count)

    scheduler.start()
    expect(played[count].step).toBe(0)
  })

  it('starts from a given step', () => {
    scheduler.start(14)
    vi.advanceTimersByTime(500)
    expect(played.slice(0, 4).map(({ step }) => step)).toEqual([14, 15, 0, 1])
    expect(played[0].time).toBeCloseTo(START, 9)
  })
})
