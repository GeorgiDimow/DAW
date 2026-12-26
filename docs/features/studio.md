# Studio

**Status:** built

The screen where a user makes a beat and hears it. It follows the split into `domain/`, `audio/` and
`studio/` from [architecture.md](../architecture.md#inside-the-browser).

## Purpose

Until now a signed-in user sees only their email address. The studio is the first part of the DAW that
makes music, and the base for everything after it: saving, new sounds and longer arrangements.

## What the user can do

After logging in, the user lands in the studio. It shows four tracks (kick, snare, hi-hat and clap),
each with a row of 16 steps. Together the 16 steps are one bar, and the bar repeats.

- **Play, pause and stop.** Pause keeps the position, and Play continues from the step after the last one
  heard. Stop goes back to step 1. The step being heard is highlighted, and stays highlighted on pause.
- **Play and pause with the space bar**, wherever the focus is on the page, except in the project's name.
- **Turn steps on and off** by clicking them, also while the beat plays.
- **Turn on many steps at once** by holding the left mouse button and moving over them, on one track or
  across several. Steps that are already on stay on.
- **Turn off many steps at once** in the same way with the right mouse button. A right click without
  moving turns off one step.
- **Change the tempo**, from 60 to 200 beats per minute. It applies on Enter or on leaving the field. A
  number outside the limits becomes the nearest limit.
- **Set each track's volume, or mute it.** The volume is in decibels (dB) and shown next to the slider. It
  goes from 0 dB down to -40 dB, and the lowest position is off. Unmuting brings back the volume it had.
- **Clear** all steps. Tempo and volumes stay.

A new studio starts at 120 beats per minute with a simple beat already filled in, so the first press of
Play makes sound.

When something is not normal:

- **There are unsaved changes.** [Saving projects](projects.md) describes how they are kept and restored.
- **The browser cannot start audio.** The studio shows a message, and the grid still works. Some browsers
  report no error without a sound device, so the studio gives up after 3 seconds.
- **The login expires while playing.** The music goes on, because playing sends no requests. The user has
  to log in again on the next save.

## Design

```mermaid
flowchart LR
    UI["studio/: grid and controls"] -->|"edits"| DO["domain/: project"]
    DO -->|"current project"| EN["audio/: engine"]
    EN --> SC["scheduler: when"]
    EN --> IN["instruments: what"]
    IN --> V["track volume"] --> M["master volume and limiter"]
    EN -->|"step being heard"| UI
```

### The project

```ts
type Track = {
  id: string
  name: string
  instrument: string // 'kick', 'snare', ...
  volume: number // in dB: 0 is loudest, -40 is off
  muted: boolean
  steps: boolean[] // 16
}

type Project = { schemaVersion: 1; tempo: number; tracks: Track[] }
```

Every edit is a function that takes a project and returns a changed copy: `toggleStep`, `setStep`,
`setTempo`, `setVolume`, `toggleMute` and `clearSteps`. The limits are applied there, so the screen
cannot create an invalid project.

### The engine

The studio knows only this interface:

```ts
interface AudioEngine {
  start(): Promise<void> // from the first step, or from where it was paused
  pause(): void
  stop(): void
  setProject(project: Project): void
  currentStep(): number | null // null when stopped, or before the first step is heard
  dispose(): void
}
```

The page passes the studio a function that creates the real engine, and tests pass one that creates a
fake. ESLint stops `studio/` from importing the real engine directly. The browser allows sound only
after a click, so the studio calls that function on the first Play.

### Timing

A step is a sixteenth note, which lasts `60 / tempo / 4` seconds: 125 ms at 120 beats per minute.
JavaScript timers can fire many milliseconds late, which is easy to hear in a drum beat. The audio
system has its own exact clock, so the scheduler uses both:

1. A timer wakes it about every 25 ms.
2. It hands every step that falls in the next 100 ms to the audio system, with its exact start time.

A timer can then be up to about 75 ms late without anyone hearing it. The price is that a change made
less than 100 ms before a step may be heard only on the next bar. A new tempo sets the spacing from the
next step on.

If the timer is later than that, for example because the computer was busy, the scheduler skips the
steps it missed. The beat has a short gap but stays in time, instead of playing the missed steps all
at once.

Pausing silences the steps that were handed over but not heard yet. Playing again starts with the first
of those, so no step is lost or heard twice.

### Volume

Hearing works in ratios: turning a sound from 0 to -10 dB is heard as about the same change as from -10
to -20 dB. So the slider moves in steps of 1 dB, and the engine converts to what Web Audio needs with
`10 ^ (dB / 20)`. A slider for that raw number, as we had first, does almost nothing over most of its
length and then drops suddenly near the end.

New tracks start at -6 dB, which leaves room to make one louder than the others.

### Mouse and keyboard

The left button turns on every step it passes, and the right button turns them off. Passing a step twice
therefore does not flip it back. A fast movement can jump over steps between two mouse events, so the
line between the two positions is filled in as well.

A left press becomes a drag only when the pointer reaches another step. Until then it is an ordinary
click, which switches the step on or off. After a drag the browser may still report a click, if the
button comes up on the step where it went down. The studio ignores that one, or the step would be
switched off again.

The browser's right-click menu is turned off over the steps only. Drawing is for the mouse and trackpad:
on a phone, moving a finger scrolls the grid, and tapping switches a step.

The space bar normally presses the button that has the focus. After clicking a step, that would switch
the step again instead of pausing. So in the studio the space bar always means play or pause, and Enter
presses the focused button. Holding the space bar down counts as one press. Only the project's name takes
the space bar for itself, because a name can contain spaces.

### Sounds

Each instrument is one file with one function:

```ts
interface Instrument {
  trigger(context: BaseAudioContext, destination: AudioNode, time: number): void
}
```

| Sound | How it is made |
| --- | --- |
| Kick | A sine tone that drops quickly from high to low |
| Snare | Filtered noise with a short tone under it |
| Hi-hat | Very short noise with only the high frequencies |
| Clap | A few bursts of noise close together |

A list maps each ID, such as `kick`, to its instrument. A new sound is a new file and a new line in
that list. A track whose instrument is not in the list stays silent and does not break the others.

Each track has its own volume control, and all tracks go through a limiter, so four sounds on the same
step do not distort. Stopping fades the output within a few milliseconds, which avoids a click and
silences steps that were already scheduled.

## Decisions

| Decision | Why | Considered instead |
| --- | --- | --- |
| Use Web Audio directly | Our needs are small, and timing is the part of a DAW worth understanding and showing | Tone.js: does more, but adds a large dependency and hides the timing |
| Generate the drums in code | No files to host, download or license | Recorded samples: more realistic, and possible later as another instrument |
| Keep the scheduler separate from Web Audio | It can be tested with a fake clock, without a browser | Timing inside the engine: could only be checked by ear |
| Keep state in a React reducer | One screen uses it, and the rules are already in `domain/` | A state library: a dependency without a need yet |
| The studio asks for the current step on every screen refresh | The highlight follows what is heard, not what was scheduled up to 100 ms earlier | The engine announcing each step: arrives early and needs its own delay |
| Start with a beat filled in | A first press of Play that is silent looks broken | An empty grid: only one Clear away |
| Volume in dB, from 0 to -40 | Equal movements of the slider sound like equal changes, and below -40 dB a drum cannot be heard in the beat | The raw 0 to 1 value: does not match what is heard. A range up to +6 dB, as on a mixing desk: would push the limiter, and the other tracks can be turned down instead |
| The space bar always plays or pauses | It is the habit from every DAW, and must work right after clicking a step | Only when no button has the focus: would fail after almost every click |
| Dragging with the left button turns steps on, with the right button off | Each button always does the same thing, whatever the steps under it look like | One button for both, where the first step decides: works without a right button, but the same movement can add or remove |
| A left click still turns off a step that is on | Phones and keyboards have no right button, so this is their only way to remove one step | A click that only adds: they could only remove steps with Clear |
| Steps are ordinary buttons | They work with a keyboard and screen readers without extra code | Arrow keys to move through the grid: fewer Tab presses, but more code. Worth adding later |

## Out of scope

- Saving and loading, which have [their own document](projects.md).
- Adding, removing or renaming tracks. The project already allows any number, but the screen shows the
  four fixed ones.
- More than one bar, swing, and steps with different loudness.
- Undo, and keyboard shortcuts other than the space bar and Ctrl+S.
- Drawing steps by touch. Moving a finger scrolls the grid on a phone, so tapping stays the way there.
- The backend and the cluster. This feature changes only the frontend image and adds no requests.

## Testing

**Automated, in CI:**

- Project functions: each edit, the limits, and that the original project is never changed.
- Scheduler, with a fake clock: exact step times, wrapping from step 16 to step 1, a tempo change while
  playing, a late timer, starting from a given step, and that no step plays twice.
- Volume: the conversion from dB, and that the lowest position is silent.
- Studio, with a fake engine: every control, the highlighted step, the message when audio fails, and
  that leaving the page releases the engine.
- The space bar right after clicking a step, in the tempo field, and held down. It must not switch a step.
- The mouse: a click switches a step once, a left drag only turns steps on, also when it starts on a step
  that is on or ends where it began, a right drag only turns them off, moving without a button does
  nothing, and the menu stays closed over the steps.
- Every instrument in the starting beat exists in the list.
- ESLint checks what `domain/`, `audio/` and `studio/` import.

**By hand, in Chrome and Firefox.** The test environment has no audio, so these cannot run in CI:

- All four sounds are recognisable, and do not distort when they play on the same step.
- The timing is steady at 60, 120 and 200 beats per minute, including while clicking steps quickly.
- The timing stays steady for a few minutes with the tab in the background. Browsers slow down timers
  in background tabs but should not do so while a tab plays sound. If they do, the timer moves to a web
  worker.
- Stop and pause are immediate and have no click, and playing after a pause continues in the right place.
- The volume slider sounds even over its whole length.
- Holding either button and moving fast leaves no gaps, and works again after letting go outside the
  window. Browsers differ in how they handle the space bar and dragging, so check both.
- The studio is usable on a phone-sized screen, where the grid scrolls sideways.

## Decisions that changed

The first version was built as planned. Trying it out then changed these decisions:

| Planned | Now | Why |
| --- | --- | --- |
| Volume from 0 to 1 | Volume in dB, from 0 to -40 | The slider did not match how loud the sound was |
| Play and Stop, always from step 1, and no keyboard shortcuts | Play, Pause and Stop, with the space bar for play and pause | Reaching for the mouse to stop and start breaks the flow of working on a beat |
| Steps change one click at a time | Holding the left mouse button turns on every step it passes, and the right button turns them off | Filling a row, such as the hi-hat, took up to 16 clicks |
| In between: the right button turned steps on, and nothing removed many at once | Left adds, right removes | Adding belongs on the button that already switches steps, which leaves the right one for removing |

The code was compared with every decision above before the
pull request, and one detail was added: the 3 seconds to wait for audio to start.

No project had been saved at that time, so changing the volume needed no conversion and `schemaVersion`
stayed 1. The exception for the project's name came later, with [saving projects](projects.md).
