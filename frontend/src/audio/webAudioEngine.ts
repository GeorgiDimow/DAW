import { type Project, stepSeconds, type Track } from '../domain/project'
import type { AudioEngine } from './engine'
import { instruments } from './instruments'
import { Scheduler } from './scheduler'

/** Leaves room for several sounds at once before the limiter has to work. */
const MASTER_VOLUME = 0.6
/** Volume changes glide over a few milliseconds, because a sudden jump is heard as a click. */
const GLIDE_SECONDS = 0.005
const FADE_OUT_MS = 50

/** What exists only while playing. */
type Run = {
  scheduler: Scheduler
  output: GainNode
  trackVolumes: Map<string, GainNode>
  /** Steps handed to the audio system: the one being heard, and those still to come. */
  scheduled: { step: number; time: number }[]
}

function audibleVolume(track: Track): number {
  return track.muted ? 0 : track.volume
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
  /** Set by start() and cleared by stop(), which may come while the browser starts audio. */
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
    await this.context.resume()
    if (this.wanted && !this.run) this.run = this.createRun()
  }

  stop() {
    this.wanted = false
    if (!this.run) return
    const { scheduler, output } = this.run
    this.run = null
    scheduler.stop()
    // Silences the steps already handed over as well. The next start gets a new output.
    output.gain.setTargetAtTime(0, this.context.currentTime, GLIDE_SECONDS)
    setTimeout(() => output.disconnect(), FADE_OUT_MS)
  }

  setProject(project: Project) {
    this.project = project
    if (!this.run) return
    for (const track of project.tracks) {
      this.trackVolume(this.run, track).gain.setTargetAtTime(
        audibleVolume(track),
        this.context.currentTime,
        GLIDE_SECONDS,
      )
    }
  }

  currentStep() {
    if (!this.run) return null
    const { scheduled } = this.run
    this.dropFinished(scheduled)
    return scheduled.length > 0 && scheduled[0].time <= this.heardTime() ? scheduled[0].step : null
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
    run.scheduler.start()
    return run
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
      volume.gain.value = audibleVolume(track)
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
