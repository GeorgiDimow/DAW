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

- **Play and stop.** Playing always starts from step 1. The step being heard is highlighted.
- **Turn steps on and off** by clicking them, also while the beat plays.
- **Change the tempo**, from 60 to 200 beats per minute. It applies on Enter or on leaving the field. A
  number outside the limits becomes the nearest limit.
- **Set each track's volume, or mute it.** Unmuting brings back the volume it had.
- **Clear** all steps. Tempo and volumes stay.

A new studio starts at 120 beats per minute with a simple beat already filled in, so the first press of
Play makes sound.

When something is not normal:

- **Nothing is saved yet.** Reloading the page or logging out loses the beat, and the studio says so on
  the screen. Saving is the next feature.
- **The browser cannot start audio.** The studio shows a message, and the grid still works.
- **The login expires while playing.** Nothing happens, because the studio sends no requests. The user
  has to log in again after reloading.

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
  volume: number // 0 to 1
  muted: boolean
  steps: boolean[] // 16
}

type Project = { schemaVersion: 1; tempo: number; tracks: Track[] }
```

Every edit is a function that takes a project and returns a changed copy: `toggleStep`, `setTempo`,
`setVolume`, `toggleMute` and `clearSteps`. The limits are applied there, so the screen cannot create
an invalid project.

### The engine

The studio knows only this interface:

```ts
interface AudioEngine {
  start(): Promise<void>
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
| Steps are ordinary buttons | They work with a keyboard and screen readers without extra code | Arrow keys to move through the grid: fewer Tab presses, but more code. Worth adding later |

## Out of scope

- Saving and loading: the next feature.
- Adding, removing or renaming tracks. The project already allows any number, but the screen shows the
  four fixed ones.
- More than one bar, swing, and steps with different loudness.
- Keyboard shortcuts, and undo.
- The backend and the cluster. This feature changes only the frontend image and adds no requests.

## Testing

**Automated, in CI:**

- Project functions: each edit, the limits, and that the original project is never changed.
- Scheduler, with a fake clock: exact step times, wrapping from step 16 to step 1, a tempo change while
  playing, a late timer, and that no step plays twice.
- Studio, with a fake engine: every control, the highlighted step, the message when audio fails, and
  that leaving the page releases the engine.
- Every instrument in the starting beat exists in the list.
- ESLint checks what `domain/`, `audio/` and `studio/` import.

**By hand, in Chrome and Firefox.** The test environment has no audio, so these cannot run in CI:

- All four sounds are recognisable, and do not distort when they play on the same step.
- The timing is steady at 60, 120 and 200 beats per minute, including while clicking steps quickly.
- The timing stays steady for a few minutes with the tab in the background. Browsers slow down timers
  in background tabs but should not do so while a tab plays sound. If they do, the timer moves to a web
  worker.
- Stop is immediate and has no click.
- The studio is usable on a phone-sized screen, where the grid scrolls sideways.

## Decisions that changed

None. The code was compared with every decision above before the pull request. Two details were added to
this document: when a new tempo takes effect, and that no step is highlighted before the first one is
heard.
