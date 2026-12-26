import type { Instrument } from './instrument'
import { fadingGain, filteredNoise } from './parts'

/** Several hands never land together: short bursts, then a longer one that dies away. */
const BURSTS = [
  { delay: 0, length: 0.01 },
  { delay: 0.011, length: 0.01 },
  { delay: 0.022, length: 0.18 },
]

/** A few bursts of noise close together. */
export const clap: Instrument = {
  trigger(context, destination, time) {
    for (const { delay, length } of BURSTS) {
      const start = time + delay
      filteredNoise(context, start, length, { type: 'bandpass', frequency: 1500 })
        .connect(fadingGain(context, start, 0.9, length))
        .connect(destination)
    }
  },
}
