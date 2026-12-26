/** Building blocks the drum sounds share. */

/** As good as silent. An exponential fade cannot reach zero. */
const SILENCE = 0.001

/** A volume that jumps to `peak` at `time` and then dies away. */
export function fadingGain(context: BaseAudioContext, time: number, peak: number, length: number) {
  const gain = context.createGain()
  gain.gain.setValueAtTime(peak, time)
  gain.gain.exponentialRampToValueAtTime(SILENCE, time + length)
  return gain
}

const noiseBuffers = new WeakMap<BaseAudioContext, AudioBuffer>()

/** One second of noise, made once for each context. */
function noiseBuffer(context: BaseAudioContext): AudioBuffer {
  let buffer = noiseBuffers.get(context)
  if (!buffer) {
    buffer = context.createBuffer(1, context.sampleRate, context.sampleRate)
    const samples = buffer.getChannelData(0)
    for (let i = 0; i < samples.length; i++) samples[i] = Math.random() * 2 - 1
    noiseBuffers.set(context, buffer)
  }
  return buffer
}

/** Noise with part of its frequencies removed. The caller connects the result. */
export function filteredNoise(
  context: BaseAudioContext,
  time: number,
  length: number,
  filter: { type: BiquadFilterType; frequency: number },
) {
  const source = context.createBufferSource()
  source.buffer = noiseBuffer(context)
  const biquad = context.createBiquadFilter()
  biquad.type = filter.type
  biquad.frequency.value = filter.frequency
  source.connect(biquad)
  source.start(time)
  source.stop(time + length)
  return biquad
}
