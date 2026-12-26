import type { Instrument } from './instrument'
import { fadingGain, filteredNoise } from './parts'

const LENGTH = 0.06

/** Very short noise with only the high frequencies. */
export const hihat: Instrument = {
  trigger(context, destination, time) {
    filteredNoise(context, time, LENGTH, { type: 'highpass', frequency: 7000 })
      .connect(fadingGain(context, time, 0.5, LENGTH))
      .connect(destination)
  },
}
