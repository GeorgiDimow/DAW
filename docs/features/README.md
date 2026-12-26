# Feature documents

Each feature has a document here, written before its code. Writing it first brings up the hard
questions while changing the answer is still cheap. Keeping it up to date leaves a record of why the
feature works the way it does.

## How a feature is built

1. **Write the document** as the first commit on the feature branch, using the outline below.
2. **Review it.** Feature code starts only after the document is approved.
3. **Build the feature** as the document describes. If a decision turns out to be wrong and changing it
   affects users or other features, agree on the change first.
4. **Compare the code with the document** before opening the pull request, decision by decision. Update
   the document to describe what was really built, and list every difference under "Decisions that
   changed".
5. **Repeat that list in the pull request**, so a reviewer sees it straight away.

If a feature takes more than one pull request, steps 4 and 5 apply to each of them.

## Outline

```markdown
# <Feature>

**Status:** planned | in progress | built

## Purpose
What problem it solves, and for whom.

## What the user can do
The behaviour, including what happens when something goes wrong.

## Design
The parts, the data and how they work together. Link to architecture.md instead of repeating it.

## Decisions
Each decision, the reason for it, and what was considered instead.

## Out of scope
What it does not do, and why.

## Testing
How we know that it works: automated tests, and what to check by hand.

## Decisions that changed
For each one: what was planned, what was built, and why. "None" if nothing changed.
```
