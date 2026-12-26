import type { Instrument } from './instrument'
import { fadingGain } from './parts'

const LENGTH = 0.4

/** A sine tone that drops quickly from high to low. */
export const kick: Instrument = {
  trigger(context, destination, time) {
    const tone = context.createOscillator()
    tone.frequency.setValueAtTime(160, time)
    tone.frequency.exponentialRampToValueAtTime(48, time + 0.1)
    tone.connect(fadingGain(context, time, 1, LENGTH)).connect(destination)
    tone.start(time)
    tone.stop(time + LENGTH)
  },
}
