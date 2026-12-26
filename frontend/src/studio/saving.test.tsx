import { act, fireEvent, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'

import { createProject, setTempo } from '../domain/project'
import type { Draft } from '../storage/draftStore'
import { StorageError, type SavedProject } from '../storage/projectRepository'
import { fakeDrafts, fakeRepository } from '../test/fakes'
import { Studio } from './Studio'

const saved = (revision = 3): SavedProject => ({
  id: 1,
  name: 'My beat',
  project: createProject(),
  revision,
})
/** Different from the saved project in its name and its tempo */
const draft = (revision = 3): Draft => ({
  name: 'My draft',
  project: setTempo(createProject(), 90),
  revision,
})

function renderStudio(drafts = fakeDrafts()) {
  const repository = fakeRepository()
  const onSignedOut = vi.fn()
  const onMoved = vi.fn()
  const engine = {
    start: vi.fn(async () => {}),
    pause: vi.fn(),
    stop: vi.fn(),
    setProject: vi.fn(),
    currentStep: () => null,
    dispose: vi.fn(),
  }
  const view = render(
    <Studio
      createEngine={() => engine}
      saved={saved()}
      repository={repository}
      drafts={drafts}
      onSignedOut={onSignedOut}
      onMoved={onMoved}
    />,
  )
  return { repository, drafts, engine, onSignedOut, onMoved, user: userEvent.setup(), ...view }
}

const button = (name: string) => screen.getByRole('button', { name })
const status = () => screen.getByRole('status').textContent
const value = (label: string) => screen.getByLabelText<HTMLInputElement>(label).value
const conflict = () => new StorageError('conflict', 'Saved somewhere else.')

/** Holds a request until the test lets it finish. */
function pending<T>() {
  let finish!: (value: T) => void
  const promise = new Promise<T>((resolve) => (finish = resolve))
  return { promise, finish }
}

describe('saving', () => {
  it('saves the name and the beat, each time from the last revision', async () => {
    const { repository, drafts, engine, user } = renderStudio()
    expect(status()).toBe('Saved')
    await user.click(button('Play'))
    await user.click(button('Kick step 2'))
    await user.type(screen.getByLabelText('Project name'), ' 2 ')
    expect(status()).toBe('Unsaved changes')
    expect(drafts.read(1)).toMatchObject({ name: 'My beat 2 ', revision: 3 })

    await user.click(button('Save'))
    const sent = repository.save.mock.calls[0][0]
    expect(sent).toMatchObject({ id: 1, name: 'My beat 2', revision: 3 })
    expect(sent.project.tracks[0].steps[1]).toBe(true)
    expect(status()).toBe('Saved')
    expect(value('Project name')).toBe('My beat 2')
    expect(drafts.read(1)).toBeNull()
    // The music goes on, and the space bar still works after using the button.
    expect(engine.stop).not.toHaveBeenCalled()
    await user.keyboard(' ')
    expect(engine.pause).toHaveBeenCalledTimes(1)

    await user.click(button('Kick step 2'))
    await user.click(button('Save'))
    expect(repository.save.mock.calls[1][0].revision).toBe(4)
  })

  it('sends nothing when there is nothing to save', async () => {
    const { repository, user } = renderStudio()
    await user.click(button('Save'))
    await user.keyboard('{Control>}s{/Control}')
    expect(repository.save).not.toHaveBeenCalled()
  })

  it.each([
    ['Ctrl+S', { key: 's', code: 'KeyS', ctrlKey: true }],
    ['Cmd+S', { key: 's', code: 'KeyS', metaKey: true }],
    ['Ctrl+S with caps lock', { key: 'S', code: 'KeyS', ctrlKey: true }],
    ['Ctrl+S on a Bulgarian keyboard', { key: 'я', code: 'KeyS', ctrlKey: true }],
    ['Ctrl+S on a Dvorak keyboard', { key: 's', code: 'Semicolon', ctrlKey: true }],
  ])('saves with %s and keeps the browser from saving the page', async (_, key) => {
    const { repository, user } = renderStudio()
    await user.click(button('Kick step 2'))
    // fireEvent returns false when the default action was prevented.
    await act(async () => expect(fireEvent.keyDown(document.body, key)).toBe(false))
    expect(repository.save).toHaveBeenCalledTimes(1)
  })

  it.each([
    ['S', { key: 's', code: 'KeyS' }],
    ['Ctrl+O on a Dvorak keyboard', { key: 'o', code: 'KeyS', ctrlKey: true }],
    ['Ctrl+Shift+S', { key: 'S', code: 'KeyS', ctrlKey: true, shiftKey: true }],
  ])('does not save with %s', async (_, key) => {
    const { repository, user } = renderStudio()
    await user.click(button('Kick step 2'))
    expect(fireEvent.keyDown(document.body, key)).toBe(true)
    expect(repository.save).not.toHaveBeenCalled()
  })

  it('includes a tempo that is still being typed', async () => {
    const { repository, user } = renderStudio()
    const tempo = screen.getByLabelText('Tempo')
    await user.clear(tempo)
    await user.type(tempo, '90')
    await user.keyboard('{Control>}s{/Control}')
    expect(repository.save.mock.calls[0][0].project.tempo).toBe(90)
    expect(document.activeElement).toBe(tempo)
  })

  it('never saves an empty name', async () => {
    const { repository, user } = renderStudio()
    await user.clear(screen.getByLabelText('Project name'))
    await user.click(button('Save'))
    expect(repository.save.mock.calls[0][0].name).toBe('Untitled')
    expect(value('Project name')).toBe('Untitled')
  })

  it('keeps edits made during a save unsaved', async () => {
    const { repository, drafts, user } = renderStudio()
    const request = pending<SavedProject>()
    repository.save.mockReturnValueOnce(request.promise)
    await user.click(button('Kick step 2'))
    await user.click(button('Save'))
    expect(status()).toBe('Saving…')
    await user.click(button('Kick step 3'))
    await user.type(screen.getByLabelText('Project name'), '!')
    await user.click(button('Save'))
    expect(repository.save).toHaveBeenCalledTimes(1)

    await act(async () => request.finish(saved(4)))
    expect(status()).toBe('Unsaved changes')
    expect(value('Project name')).toBe('My beat!')
    expect(drafts.read(1)).toMatchObject({ name: 'My beat!', revision: 4 })

    await user.click(button('Save'))
    expect(repository.save.mock.calls[1][0]).toMatchObject({ name: 'My beat!', revision: 4 })
    expect(repository.save.mock.calls[1][0].project.tracks[0].steps[2]).toBe(true)
  })

  it('removes the draft when the save finishes after leaving the studio', async () => {
    const { repository, drafts, user, unmount } = renderStudio()
    const request = pending<SavedProject>()
    repository.save.mockReturnValueOnce(request.promise)
    await user.click(button('Kick step 2'))
    await user.click(button('Save'))
    unmount()
    expect(drafts.read(1)).not.toBeNull()
    await act(async () => request.finish(saved(4)))
    expect(drafts.read(1)).toBeNull()
  })

  it('stays unsaved when the server cannot be reached, and can try again', async () => {
    const { repository, drafts, user } = renderStudio()
    repository.save.mockRejectedValueOnce(new StorageError('other', 'Cannot reach the server.'))
    await user.click(button('Kick step 2'))
    await user.click(button('Save'))
    expect(screen.getByRole('alert').textContent).toBe('Cannot reach the server.')
    expect(status()).toBe('Unsaved changes')
    expect(drafts.read(1)).not.toBeNull()

    await user.click(button('Save'))
    expect(screen.queryByRole('alert')).toBeNull()
    expect(status()).toBe('Saved')
  })

  it('leaves for the login page with the work in a draft', async () => {
    const { repository, drafts, onSignedOut, user } = renderStudio()
    repository.save.mockRejectedValueOnce(new StorageError('signed-out', 'Expired.'))
    await user.click(button('Kick step 2'))
    await user.click(button('Save'))
    expect(onSignedOut).toHaveBeenCalledTimes(1)
    expect(drafts.read(1)?.project.tracks[0].steps[1]).toBe(true)
  })
})

describe('a project that was saved somewhere else', () => {
  async function renderConflict() {
    const view = renderStudio()
    view.repository.save.mockRejectedValueOnce(conflict())
    await view.user.click(button('Kick step 2'))
    await view.user.click(button('Save'))
    expect(screen.getByRole('alert').textContent).toContain('Saved somewhere else.')
    view.repository.open.mockResolvedValue({
      ...saved(7),
      name: 'Other tab',
      project: setTempo(createProject(), 150),
    })
    return view
  }

  it('is replaced only when the user keeps their version', async () => {
    const { repository, drafts, user } = await renderConflict()
    expect(repository.save).toHaveBeenCalledTimes(1)
    await user.click(button('Keep my version'))
    const sent = repository.save.mock.calls[1][0]
    expect(sent).toMatchObject({ name: 'My beat', revision: 7 })
    expect(sent.project.tracks[0].steps[1]).toBe(true)
    expect(status()).toBe('Saved')
    expect(screen.queryByRole('alert')).toBeNull()
    expect(drafts.read(1)).toBeNull()
  })

  it('is shown when the user opens the other version', async () => {
    const { repository, drafts, user } = await renderConflict()
    await user.click(button('Open the other version'))
    expect(value('Project name')).toBe('Other tab')
    expect(value('Tempo')).toBe('150')
    expect(status()).toBe('Saved')
    expect(drafts.read(1)).toBeNull()

    await user.click(button('Kick step 3'))
    await user.click(button('Save'))
    expect(repository.save.mock.calls[1][0].revision).toBe(7)
  })

  it('is still protected after more edits and another save', async () => {
    const { repository, user } = await renderConflict()
    repository.save.mockRejectedValueOnce(conflict())
    await user.click(button('Kick step 3'))
    await user.click(button('Save'))
    expect(repository.save.mock.calls[1][0].revision).toBe(3)
    expect(button('Keep my version')).toBeTruthy()
  })
})

describe('drafts', () => {
  it('come back marked as unsaved, and can be saved', async () => {
    const { repository, user } = renderStudio(fakeDrafts({ 1: draft() }))
    expect(value('Project name')).toBe('My draft')
    expect(value('Tempo')).toBe('90')
    expect(status()).toBe('Unsaved changes')
    expect(screen.getByText(/unsaved changes from last time/)).toBeTruthy()

    await user.click(button('Save'))
    expect(repository.save.mock.calls[0][0]).toMatchObject({ name: 'My draft', revision: 3 })
    expect(screen.queryByText(/unsaved changes from last time/)).toBeNull()
  })

  it('can be thrown away', async () => {
    const { repository, drafts, user } = renderStudio(fakeDrafts({ 1: draft() }))
    repository.open.mockResolvedValue(saved())
    await user.click(button('Return to the saved version'))
    expect(value('Project name')).toBe('My beat')
    expect(value('Tempo')).toBe('120')
    expect(status()).toBe('Saved')
    expect(drafts.read(1)).toBeNull()
  })

  it('ask first when the project was saved since, also after another reload', async () => {
    const drafts = fakeDrafts({ 1: draft(2) })
    const first = renderStudio(drafts)
    expect(screen.getByRole('alert').textContent).toContain('saved somewhere else')
    first.unmount()

    const { repository, user } = renderStudio(drafts)
    expect(button('Keep my version')).toBeTruthy()
    expect(drafts.read(1)?.revision).toBe(2)
    // Saving without choosing sends the old revision, so the server refuses it.
    await user.click(button('Save'))
    expect(repository.save.mock.calls[0][0].revision).toBe(2)
  })

  it('become a new project when the original was deleted', async () => {
    const { repository, drafts, onMoved, user } = renderStudio()
    repository.save.mockRejectedValueOnce(new StorageError('missing', 'Project not found'))
    await user.click(button('Kick step 2'))
    await user.click(button('Save'))
    await user.click(button('Save as a new project'))
    const [name, project] = repository.create.mock.calls[0]
    expect(name).toBe('My beat')
    expect(project.tracks[0].steps[1]).toBe(true)
    expect(onMoved).toHaveBeenCalledWith(2)
    expect(drafts.read(1)).toBeNull()
  })
})
