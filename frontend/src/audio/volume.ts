import { MIN_VOLUME, type Track } from '../domain/project'

/** What Web Audio multiplies the sound by: 1 leaves it as it is, 0 is silent. */
export function trackGain({ volume, muted }: Pick<Track, 'volume' | 'muted'>): number {
  return muted || volume <= MIN_VOLUME ? 0 : 10 ** (volume / 20)
}
