import { type Project, stepSeconds, STEPS_PER_BAR, type Track } from '../domain/project'
import type { AudioEngine } from './engine'
import { instruments } from './instruments'
import { Scheduler } from './scheduler'
import { trackGain } from './volume'

/** Leaves room for several sounds at once before the limiter has to work. */
const MASTER_VOLUME = 0.6
/** Volume changes glide over a few milliseconds, because a sudden jump is heard as a click. */
const GLIDE_SECONDS = 0.005
const FADE_OUT_MS = 50
const START_TIMEOUT_MS = 3000

/** What exists only while playing. */
type Run = {
  scheduler: Scheduler
  output: GainNode
  trackVolumes: Map<string, GainNode>
  /** Steps handed to the audio system: the one being heard, and those still to come. */
  scheduled: { step: number; time: number }[]
}

/** Browsers allow sound only after a click, so create this in response to one. */
export function createWebAudioEngine(): AudioEngine {
  return new WebAudioEngine()
}

class WebAudioEngine implements AudioEngine {
  private readonly context = new AudioContext()
  private readonly limiter = this.context.createDynamicsCompressor()
  private project: Project | null = null
  private run: Run | null = null
  /** Where the next start() begins. */
  private startStep = 0
  private lastHeard: number | null = null
  /** Set by start(). Pausing or stopping clears it, even while the browser still starts audio. */
  private wanted = false

  constructor() {
    this.limiter.threshold.value = -6
    this.limiter.knee.value = 0
    this.limiter.ratio.value = 20
    this.limiter.attack.value = 0.001
    this.limiter.release.value = 0.1
    this.limiter.connect(this.context.destination)
  }

  async start() {
    this.wanted = true
    await Promise.race([this.context.resume(), this.failIfSilent()])
    if (this.wanted && !this.run) this.run = this.createRun()
  }

  pause() {
    if (this.run) {
      this.lastHeard = this.currentStep()
      this.startStep = this.firstUnplayedStep(this.run)
    }
    this.endRun()
  }

  stop() {
    this.endRun()
    this.startStep = 0
    this.lastHeard = null
  }

  setProject(project: Project) {
    this.project = project
    if (!this.run) return
    for (const track of project.tracks) {
      this.trackVolume(this.run, track).gain.setTargetAtTime(
        trackGain(track),
        this.context.currentTime,
        GLIDE_SECONDS,
      )
    }
  }

  currentStep() {
    if (this.run) {
      const { scheduled } = this.run
      this.dropFinished(scheduled)
      if (scheduled[0]?.time <= this.heardTime()) this.lastHeard = scheduled[0].step
    }
    return this.lastHeard
  }

  dispose() {
    this.stop()
    void this.context.close()
  }

  private createRun(): Run {
    const output = this.context.createGain()
    output.gain.value = MASTER_VOLUME
    output.connect(this.limiter)
    const run: Run = {
      output,
      trackVolumes: new Map(),
      scheduled: [],
      scheduler: new Scheduler({
        now: () => this.context.currentTime,
        stepSeconds: () => stepSeconds(this.project?.tempo ?? 120),
        onStep: (step, time) => this.playStep(run, step, time),
      }),
    }
    run.scheduler.start(this.startStep)
    return run
  }

  /** Without a sound device, some browsers keep waiting for one and never report an error. */
  private failIfSilent(): Promise<void> {
    return new Promise((resolve, reject) => {
      setTimeout(() => {
        if (!this.wanted || this.context.state === 'running') return resolve()
        this.wanted = false
        reject(new Error('The browser did not start audio in time.'))
      }, START_TIMEOUT_MS)
    })
  }

  private endRun() {
    this.wanted = false
    if (!this.run) return
    const { scheduler, output } = this.run
    this.run = null
    scheduler.stop()
    // Silences the steps already handed over as well. The next start gets a new output.
    output.gain.setTargetAtTime(0, this.context.currentTime, GLIDE_SECONDS)
    setTimeout(() => output.disconnect(), FADE_OUT_MS)
  }

  /** The first step that was handed over but has not played, or the one after the last. */
  private firstUnplayedStep({ scheduled }: Run): number {
    const unplayed = scheduled.find(({ time }) => time > this.context.currentTime)
    if (unplayed) return unplayed.step
    const last = scheduled.at(-1)
    return last ? (last.step + 1) % STEPS_PER_BAR : this.startStep
  }

  private playStep(run: Run, step: number, time: number) {
    // Also here, because nobody asks for the current step while the tab is in the background.
    this.dropFinished(run.scheduled)
    run.scheduled.push({ step, time })
    for (const track of this.project?.tracks ?? []) {
      if (!track.steps[step]) continue
      instruments.get(track.instrument)?.trigger(this.context, this.trackVolume(run, track), time)
    }
  }

  private trackVolume(run: Run, track: Track): GainNode {
    let volume = run.trackVolumes.get(track.id)
    if (!volume) {
      volume = this.context.createGain()
      volume.gain.value = trackGain(track)
      volume.connect(run.output)
      run.trackVolumes.set(track.id, volume)
    }
    return volume
  }

  /** Drops every step that a later one has already replaced. */
  private dropFinished(scheduled: Run['scheduled']) {
    while (scheduled.length > 1 && scheduled[1].time <= this.heardTime()) scheduled.shift()
  }

  /** Sound reaches the speakers a little after the audio clock, most of all over Bluetooth. */
  private heardTime(): number {
    return this.context.currentTime - (this.context.outputLatency || 0)
  }
}
