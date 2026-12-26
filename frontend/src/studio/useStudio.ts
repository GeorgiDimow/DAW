import { useEffect, useReducer, useRef, useState } from 'react'

import type { AudioEngine } from '../audio/engine'
import { createProject, type Project } from '../domain/project'

type Edit = (project: Project) => Project

/** Holds the project and keeps the engine playing the latest version of it. */
export function useStudio(createEngine: () => AudioEngine) {
  // The rules for every edit are functions in domain/, so the reducer only applies them.
  const [project, edit] = useReducer(
    (current: Project, change: Edit) => change(current),
    undefined,
    createProject,
  )
  const [playing, setPlaying] = useState(false)
  const [currentStep, setCurrentStep] = useState<number | null>(null)
  const [error, setError] = useState<string | null>(null)
  const engine = useRef<AudioEngine | null>(null)

  useEffect(() => {
    engine.current?.setProject(project)
  }, [project])

  useEffect(
    () => () => {
      engine.current?.dispose()
      engine.current = null
    },
    [],
  )

  // Asks on every screen refresh, so the highlight follows what is heard.
  useEffect(() => {
    if (!playing) return
    let frame = requestAnimationFrame(function update() {
      setCurrentStep(engine.current?.currentStep() ?? null)
      frame = requestAnimationFrame(update)
    })
    return () => cancelAnimationFrame(frame)
  }, [playing])

  async function play() {
    setError(null)
    setPlaying(true)
    try {
      // Created here because browsers allow sound only after a click.
      engine.current ??= createEngine()
      engine.current.setProject(project)
      await engine.current.start()
    } catch {
      setPlaying(false)
      setError('Your browser could not start audio. Check your sound settings and try again.')
    }
  }

  /** The highlight stays where it is, to show where Play continues. */
  function pause() {
    engine.current?.pause()
    setPlaying(false)
  }

  function stop() {
    engine.current?.stop()
    setPlaying(false)
    setCurrentStep(null)
  }

  return { project, edit, playing, currentStep, error, play, pause, stop }
}
