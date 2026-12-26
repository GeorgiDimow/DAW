export const STEPS_PER_BAR = 16
export const MIN_TEMPO = 60
export const MAX_TEMPO = 200

export type Track = {
  id: string
  name: string
  /** Which sound plays, such as 'kick'. The list of sounds belongs to audio/. */
  instrument: string
  /** 0 to 1 */
  volume: number
  muted: boolean
  steps: boolean[]
}

export type Project = {
  schemaVersion: 1
  /** Beats per minute. A beat is four steps. */
  tempo: number
  tracks: Track[]
}

/** 'x' is a step that plays. */
function track(instrument: string, name: string, pattern: string): Track {
  const steps = Array.from({ length: STEPS_PER_BAR }, (_, step) => pattern[step] === 'x')
  return { id: instrument, name, instrument, volume: 0.8, muted: false, steps }
}

/** A new project has a beat in it, so the first press of Play makes sound. */
export function createProject(): Project {
  return {
    schemaVersion: 1,
    tempo: 120,
    tracks: [
      track('kick', 'Kick', 'x---x---x---x---'),
      track('snare', 'Snare', '----x-------x---'),
      track('hihat', 'Hi-hat', '--x---x---x---x-'),
      track('clap', 'Clap', '---------------x'),
    ],
  }
}

export function stepSeconds(tempo: number): number {
  return 60 / tempo / 4
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value))
}

function updateTrack(project: Project, trackId: string, change: (track: Track) => Track): Project {
  return {
    ...project,
    tracks: project.tracks.map((track) => (track.id === trackId ? change(track) : track)),
  }
}

export function toggleStep(project: Project, trackId: string, step: number): Project {
  return updateTrack(project, trackId, (track) => ({
    ...track,
    steps: track.steps.map((on, index) => (index === step ? !on : on)),
  }))
}

export function setTempo(project: Project, tempo: number): Project {
  if (!Number.isFinite(tempo)) return project
  return { ...project, tempo: clamp(Math.round(tempo), MIN_TEMPO, MAX_TEMPO) }
}

export function setVolume(project: Project, trackId: string, volume: number): Project {
  if (!Number.isFinite(volume)) return project
  return updateTrack(project, trackId, (track) => ({ ...track, volume: clamp(volume, 0, 1) }))
}

export function toggleMute(project: Project, trackId: string): Project {
  return updateTrack(project, trackId, (track) => ({ ...track, muted: !track.muted }))
}

export function clearSteps(project: Project): Project {
  return {
    ...project,
    tracks: project.tracks.map((track) => ({ ...track, steps: track.steps.map(() => false) })),
  }
}
