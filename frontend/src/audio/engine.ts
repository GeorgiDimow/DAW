import type { Project } from '../domain/project'

/** All the studio knows about sound. */
export interface AudioEngine {
  /**
   * Plays from the first step, or from where it was paused. Rejects if the browser cannot start
   * audio.
   */
  start(): Promise<void>
  /** Keeps the position. */
  pause(): void
  /** Goes back to the first step. */
  stop(): void
  /** Takes effect while playing, too. */
  setProject(project: Project): void
  /** The step heard last, or null when stopped or before the first one is heard. */
  currentStep(): number | null
  dispose(): void
}
