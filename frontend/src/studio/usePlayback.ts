import { useEffect, useRef, useState } from 'react'

import type { AudioEngine } from '../audio/engine'
import type { Project } from '../domain/project'

/** Plays the project, always the latest version of it. */
export function usePlayback(createEngine: () => AudioEngine, project: Project) {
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

  return { playing, currentStep, error, play, pause, stop }
}
