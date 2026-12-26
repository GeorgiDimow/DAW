import { expect, it } from 'vitest'

import { createProject } from '../../domain/project'
import { instruments } from '.'

it('has every sound that a new project uses', () => {
  for (const track of createProject().tracks) {
    expect(instruments.has(track.instrument), track.instrument).toBe(true)
  }
})
