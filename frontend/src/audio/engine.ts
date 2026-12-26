import type { Project } from '../domain/project'

/** All the studio knows about sound. */
export interface AudioEngine {
  /** Plays from the first step. Rejects if the browser cannot start audio. */
  start(): Promise<void>
  stop(): void
  /** Takes effect while playing, too. */
  setProject(project: Project): void
  /** The step being heard now, or null when there is none. */
  currentStep(): number | null
  dispose(): void
}
