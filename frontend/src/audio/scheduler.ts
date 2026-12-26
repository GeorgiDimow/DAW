import { STEPS_PER_BAR } from '../domain/project'

const WAKE_EVERY_MS = 25
const LOOK_AHEAD_SECONDS = 0.1
/** Time for the first step to reach the audio system before it has to play. */
const START_DELAY_SECONDS = 0.05

type Options = {
  /** The audio clock, in seconds. */
  now: () => number
  /** Read for every step, so a tempo change applies while playing. */
  stepSeconds: () => number
  onStep: (step: number, time: number) => void
}

/**
 * Decides when each step plays. Timers are too uneven to play from directly, so a timer only
 * wakes the scheduler, which hands over the coming steps with exact times on the audio clock.
 */
export class Scheduler {
  private readonly options: Options
  private timer: ReturnType<typeof setInterval> | undefined
  private nextStep = 0
  private nextTime = 0

  constructor(options: Options) {
    this.options = options
  }

  start(fromStep = 0) {
    this.stop()
    this.nextStep = fromStep
    this.nextTime = this.options.now() + START_DELAY_SECONDS
    this.timer = setInterval(() => this.wake(), WAKE_EVERY_MS)
    this.wake()
  }

  stop() {
    clearInterval(this.timer)
  }

  private wake() {
    const now = this.options.now()
    if (this.nextTime < now) {
      // Woken too late. Skip what was missed, so the beat stays in time instead of rushing.
      this.advance(Math.ceil((now - this.nextTime) / this.options.stepSeconds()))
    }
    while (this.nextTime < now + LOOK_AHEAD_SECONDS) {
      this.options.onStep(this.nextStep, this.nextTime)
      this.advance(1)
    }
  }

  private advance(steps: number) {
    this.nextStep = (this.nextStep + steps) % STEPS_PER_BAR
    this.nextTime += steps * this.options.stepSeconds()
  }
}
