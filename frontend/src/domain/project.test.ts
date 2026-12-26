import { describe, expect, it } from 'vitest'

import {
  clearSteps,
  createProject,
  projectName,
  type Project,
  setStep,
  setTempo,
  setVolume,
  stepSeconds,
  STEPS_PER_BAR,
  toggleMute,
  toggleStep,
} from './project'

const kickOf = (project: Project) => project.tracks.find((track) => track.id === 'kick')!

describe('project', () => {
  it('starts with a beat, one bar long on every track', () => {
    const project = createProject()
    expect(project.tracks.map((track) => track.name)).toEqual(['Kick', 'Snare', 'Hi-hat', 'Clap'])
    for (const track of project.tracks) {
      expect(track.steps).toHaveLength(STEPS_PER_BAR)
      expect(track.steps).toContain(true)
    }
  })

  it('turns one step of one track off and on again', () => {
    const project = createProject()
    const off = toggleStep(project, 'kick', 0)
    expect(kickOf(off).steps[0]).toBe(false)
    expect(kickOf(off).steps.slice(1)).toEqual(kickOf(project).steps.slice(1))
    expect(off.tracks.slice(1)).toEqual(project.tracks.slice(1))
    expect(toggleStep(off, 'kick', 0)).toEqual(project)
  })

  it.each([
    [90, 90],
    [90.6, 91],
    [59, 60],
    [-5, 60],
    [201, 200],
    [NaN, 120],
  ])('sets a tempo of %d to %d', (tempo, expected) => {
    expect(setTempo(createProject(), tempo).tempo).toBe(expected)
  })

  it('sets a step on or off, and leaves one that is so already', () => {
    const project = createProject() // step 0 of the kick is on, step 1 is off
    expect(setStep(project, 'kick', 1, true)).toEqual(toggleStep(project, 'kick', 1))
    expect(setStep(project, 'kick', 0, false)).toEqual(toggleStep(project, 'kick', 0))
    expect(setStep(project, 'kick', 0, true)).toBe(project)
    expect(setStep(project, 'kick', 1, false)).toBe(project)
  })

  it.each([
    [-12, -12],
    [-41, -40],
    [3, 0],
    [NaN, -6],
  ])('sets a volume of %d dB to %d dB', (volume, expected) => {
    expect(kickOf(setVolume(createProject(), 'kick', volume)).volume).toBe(expected)
  })

  it('keeps the volume while muted', () => {
    const muted = toggleMute(setVolume(createProject(), 'kick', -12), 'kick')
    expect(kickOf(muted)).toMatchObject({ muted: true, volume: -12 })
    expect(kickOf(toggleMute(muted, 'kick'))).toMatchObject({ muted: false, volume: -12 })
  })

  it('clears the steps but not the tempo or the volumes', () => {
    const cleared = clearSteps(setTempo(setVolume(createProject(), 'kick', -12), 90))
    expect(cleared.tracks.flatMap((track) => track.steps)).not.toContain(true)
    expect(cleared.tempo).toBe(90)
    expect(kickOf(cleared).volume).toBe(-12)
  })

  it('never changes the project it was given', () => {
    const project = createProject()
    toggleStep(project, 'kick', 0)
    setStep(project, 'kick', 1, true)
    setTempo(project, 90)
    setVolume(project, 'kick', -20)
    toggleMute(project, 'kick')
    clearSteps(project)
    expect(project).toEqual(createProject())
  })

  it('counts a step as a sixteenth note', () => {
    expect(stepSeconds(120)).toBe(0.125)
  })

  it('cleans up a name before saving', () => {
    expect(projectName('  My beat ')).toBe('My beat')
    expect(projectName('one\ttwo')).toBe('one two')
    expect(projectName('   ')).toBe('Untitled')
  })
})
