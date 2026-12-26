import { clap } from './clap'
import { hihat } from './hihat'
import type { Instrument } from './instrument'
import { kick } from './kick'
import { snare } from './snare'

/** Every sound a track can name. To add one, write its file and list it here. */
export const instruments: ReadonlyMap<string, Instrument> = new Map([
  ['kick', kick],
  ['snare', snare],
  ['hihat', hihat],
  ['clap', clap],
])
