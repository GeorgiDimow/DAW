import type { Instrument } from './instrument'
import { fadingGain, filteredNoise } from './parts'

const NOISE_LENGTH = 0.2
const TONE_LENGTH = 0.1

/** Filtered noise with a short tone under it. */
export const snare: Instrument = {
  trigger(context, destination, time) {
    filteredNoise(context, time, NOISE_LENGTH, { type: 'highpass', frequency: 1200 })
      .connect(fadingGain(context, time, 0.6, NOISE_LENGTH))
      .connect(destination)

    const tone = context.createOscillator()
    tone.type = 'triangle'
    tone.frequency.value = 185
    tone.connect(fadingGain(context, time, 0.6, TONE_LENGTH)).connect(destination)
    tone.start(time)
    tone.stop(time + TONE_LENGTH)
  },
}
