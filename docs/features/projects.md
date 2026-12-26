# Saving projects

**Status:** built

Lets a user save a beat, find it again and continue. It is built in two pull requests: first the API
under `/api`, then the screens that use it. This document covers both, because they have to agree.

## Purpose

The [studio](studio.md) forgets everything on a reload. After this feature a beat is kept in the
database, and work that is not saved yet survives a reload, a closed tab or an expired login.

## What the user can do

After logging in, the user sees their projects, with the last saved one first.

- **Start a new project.** It is created straight away as "Untitled", with the starting beat, and opens
  in the studio.
- **Open a project.** Each one has its own address, `/projects/12`, so a reload or a bookmark returns to it.
- **Rename a project**, by changing its name in the studio.
- **Save**, with a button or with Ctrl+S (Cmd+S on a Mac). The music keeps playing. The studio shows when
  there are unsaved changes, and the new name is saved together with the beat. An empty name becomes
  "Untitled".
- **Delete a project** from the list, after confirming. It cannot be undone.

Unsaved changes are also kept as a draft in the browser. Opening the project again brings them back,
still marked as unsaved, with a button to throw them away and return to the saved version.

When something is not normal:

- **The login has expired.** It lasts 30 minutes, which is shorter than many sessions. Saving then leads
  to the login page, which explains why. After logging in, the user is back in the project with the
  unsaved changes, and can save.
- **The project was saved somewhere else**, such as in a second tab. Nothing is overwritten. The studio
  asks whether to keep this version or open the other one. The same happens if a draft was made from
  an older version than the one saved now.
- **The project was deleted somewhere else.** Unsaved work can be saved as a new project, from the studio
  or when opening the address of the deleted project.
- **The server cannot be reached.** The studio says so, and the changes stay unsaved and in the draft.
- **The user already has 50 projects.** A new one is refused, with a message to delete one first.
- **The project comes from a newer version of the app**, because the tab was open during a release. The
  studio asks to reload the page instead of opening it wrongly.
- **The browser does not allow storage.** Everything works, but without drafts.

## Design

```mermaid
flowchart LR
    ST["studio/ and the project list"] --> PR["storage/: projects"]
    ST --> DR["storage/: drafts"]
    DR --> LS["Browser storage"]
    PR -->|"/api/projects"| RO["router: HTTP"]
    subgraph Backend
        RO --> RE["repository: queries"] --> PG[(Postgres)]
    end
```

### The API

Every endpoint needs a login and sees only the user's own projects.

| Method | Path | What it does |
| --- | --- | --- |
| GET | `/api/projects` | Lists `id`, `name` and `updated_at`, without the beats |
| POST | `/api/projects` | Creates a project from `name` and `document` |
| GET | `/api/projects/{id}` | Returns the whole project |
| PUT | `/api/projects/{id}` | Replaces `name` and `document`. Needs the `revision` that was loaded |
| DELETE | `/api/projects/{id}` | Deletes the project |

POST, PUT and GET of one project return the same thing:

```json
{
  "id": 12,
  "name": "Untitled",
  "document": { "schemaVersion": 1, "tempo": 120, "tracks": [] },
  "revision": 1,
  "created_at": "2026-12-26T14:00:00Z",
  "updated_at": "2026-12-26T14:00:00Z"
}
```

| Status | When |
| --- | --- |
| 401 | No login, or an expired one |
| 404 | The project does not exist, or belongs to someone else. The answer is the same, so it does not reveal which IDs exist |
| 409 | On PUT: the project was saved since it was loaded. On POST: the user has 50 projects |
| 413 | The request is larger than 64 KB |
| 422 | The project is not valid |

### Two tabs, one project

Each project has a `revision` that goes up by one with every save. A save sends the revision it started
from, and the database updates the row only if that is still the current one. The check and the update
are one SQL statement, so of two saves at the same moment only one can win. The other gets a 409.
Creating a project locks the user's row for a moment, so simultaneous requests cannot pass the limit of
50 together.

If the user chooses to keep their version, the studio fetches the current revision and saves again.

### The table

| Column | Type | Notes |
| --- | --- | --- |
| `id` | integer | |
| `owner_id` | integer | The user. Indexed, and deleting a user deletes their projects |
| `name` | text, up to 100 characters | |
| `document` | JSON | The project, as the studio uses it |
| `revision` | integer | Starts at 1 |
| `created_at`, `updated_at` | time | |

### What the backend checks

The backend checks a project against the format of version 1:

- `schemaVersion` is 1, and the tempo is a whole number from 60 to 200.
- There are 1 to 16 tracks, each with its own ID. Each has exactly 16 steps and a volume from -40 to 0 dB.
- IDs have up to 32 letters, digits, `-` or `_`. Track names have up to 50 characters.
- Names are not empty and have no control characters, which Postgres cannot always store.
- There are no unknown fields. Ignoring them would silently drop part of a user's work.
- `instrument` can be any short ID. The list of sounds belongs to the browser, so a new sound needs no
  backend change.

An error names the field and the problem, but does not repeat what was sent. Repeating it could send a
password back, and crashes for values that JSON cannot express. This applies to the whole API.

A change to the format gets a new `schemaVersion`. The backend must accept the new version before any
browser sends it, and keep accepting the old one.

### Size

A beat with four tracks is less than 1 KB. The largest valid project takes about 14 KB in the database,
so a user with 50 of those takes about 700 KB. The database has 1 GB, which is room for well over a
thousand such users, and far more with ordinary beats.

The 64 KB limit is checked while a request arrives and applies to the whole API. Without it, one huge
request could fill the backend's memory before the project is checked at all.

### In the browser

`storage/` gets two small interfaces, one for projects and one for drafts, so tests can use fakes. As
[planned](../architecture.md#inside-the-browser), it imports only from `domain/`, and also from
`src/api.ts`, which already sends requests and turns errors into messages. A new ESLint rule checks this.

A draft is written on every edit and removed by a successful save. It belongs to one user and one
project, and contains the revision it started from. Edits made while a save is on its way stay unsaved.

The space bar plays and pauses wherever the focus is, except in the name field, where it types a space.
The Save button is never disabled, because browsers send no key presses from a disabled button that has
the focus, and the space bar would stop working after every save.

Ctrl+S goes by the letter, and by the position of the key in alphabets without an S, such as Cyrillic. It
also applies a tempo that is still being typed, which otherwise happens on leaving the field.

An expired login leads back to the same project. After logging out by hand the next login starts at the
list, because it may be somebody else.

### Deploying and rolling back

The pull request with the API adds the `/api` path to the ingress in dev and prod, and to the proxy for
local development. The API goes out first and changes nothing a user can see.

The migration only adds a table, which the older code ignores. **But the rollback steps in the
[runbook](../runbook.md#roll-back) would fail.** They put all three images back, including the migration
job. An older image does not know the new migration, so its job stops with "Can't locate revision", and
Argo CD then blocks the whole sync. We tried this with a test migration, and it fails.

From now on a rollback therefore changes only the backend and frontend images. The migration job stays
on the newer image, where it has nothing left to do. The same pull request updates the runbook.

The new steps were tried on dev on 26 December 2026, from `e32b830` back to `75f6463`. Argo CD synced
without errors, the migration job changed nothing, and logging in worked on the older release. The
`projects` table stayed in place.

## Decisions

| Decision | Why | Considered instead |
| --- | --- | --- |
| The user saves, and drafts protect the rest | Trying something out does not change the saved beat, and the VM gets one request per save | Saving automatically: nothing to remember, but every experiment overwrites the beat, and there is no undo yet |
| Drafts stay in the browser | They work without a login or a network, which is when they are needed | Drafts on the server: would follow the user to another device, but fail exactly when the login has expired |
| Drafts survive closing the tab and logging out | Losing work is worse than leaving a beat on the computer. Other users of the app do not see it, but someone with access to the browser could | Removing them on logout: safer on a shared computer, but logging out loses work |
| A new project is saved at once | Every project then has an ID, so drafts and addresses have no special case | Creating it on the first save: leaves no unused "Untitled" projects, but needs extra rules everywhere |
| Refuse an outdated save, and ask | Neither version is lost without the user knowing | The last save wins: simpler, but loses work silently. Merging both: much more work for a rare case |
| One JSON document per project | See [architecture.md](../architecture.md#inside-the-cloud) | Tables for tracks and steps |
| The backend checks the whole format | The database holds only projects the studio can open | Checking only the size: no duplicate limits, but broken data would show up much later |
| Whole numbers as IDs | The same as users. The owner check protects a project, not a secret ID | Random IDs: longer addresses, and useful only with public links |
| The size limit is in the backend | It is tested with the rest, and works the same locally, in dev and in prod | A Traefik rule: stops the request earlier, but adds a custom resource that local development does not have |
| No pages in the list | 50 names are one small response | Pages: only needed if the limit grows a lot |

## Out of scope

- Undo, older versions of a project, and restoring a deleted one.
- Sharing projects, folders and search.
- Renaming from the list, and copying a project.
- Longer logins. They are the next feature, and will make the expired login rare.
- Limiting how many accounts one person can create. Without it, somebody could fill the database on
  purpose with thousands of accounts. That is worth solving before the app is widely known, but it
  belongs to accounts.

## Testing

**API, in CI, with Postgres:**

- Create, list, open, save and delete, and that the list does not contain the beats.
- The studio's starting beat is accepted.
- 401 without a login, for every endpoint. 404 for another user's project, on open, save and delete.
- A save with an old revision gets a 409 and changes nothing.
- The 51st project is refused, and works again after deleting one.
- Every limit, just inside and just outside. An unknown field, an unknown `schemaVersion`, names with
  characters that Postgres cannot store, and an ID too large for the column give a 4xx, not a 500.
- A request over 64 KB is refused, also when it does not announce its size.
- The migration works in both directions.

**Browser, in CI, with fake storage:**

- The list: new, open, delete with confirming, and the empty and failed states.
- Saving with the button and the keyboard, the unsaved marker, and edits made during a save.
- Drafts: written, restored, thrown away, removed after saving, older than the saved version, and
  separate for each user.
- An expired login, and coming back to the same project.
- The choice after a 409, for both answers, and a project deleted somewhere else.
- The space bar in the name field.

**By hand, in Chrome and Firefox:**

- Make a beat, save, reload, and open it in another browser.
- Let a login really expire, log in again and save.
- Save while playing, and listen that the timing stays steady.
- On dev: roll back to the previous release and forward again, with the new rollback steps.

## Decisions that changed

**The API.** Every decision above was built as planned. The code was compared with them before the pull
request, and testing added these details:

| Planned | Built | Why |
| --- | --- | --- |
| Invalid projects get FastAPI's standard error | Errors no longer repeat what was sent | The standard error crashed with a 500 for a volume that is not a number and for broken Unicode. It also sent a refused password back when registering |
| Not mentioned | Two tracks cannot have the same ID | The studio finds a track by its ID, so an edit would change both |
| Not mentioned | Creating a project locks the user's row | Without it, simultaneous requests could pass the limit of 50 |

**The screens.** Every decision was built as planned. Building and testing added these details:

| Planned | Built | Why |
| --- | --- | --- |
| Saving with Ctrl+S | It works in every alphabet, and includes a tempo that is still being typed | On a Bulgarian keyboard the key does not report an "s". The tempo applies only on leaving its field, so the old one would have been saved |
| Not mentioned | The Save button is never disabled | The space bar would not play or pause after saving |
| Not mentioned | An empty name becomes "Untitled" | The API refuses an empty name, and the user would get an error for a detail |
| Not mentioned | The next login after logging out starts at the list | It may be another user, who would get an error for a project they cannot open |
