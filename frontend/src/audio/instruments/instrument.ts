export interface Instrument {
  /**
   * Plays the sound once, starting at `time` on the context's clock. It works with any kind of
   * audio context, so the same sounds can later be rendered to a file.
   */
  trigger(context: BaseAudioContext, destination: AudioNode, time: number): void
}
