import { useState } from 'react'

import { MAX_TEMPO, MIN_TEMPO } from '../domain/project'

type Props = { tempo: number; onChange: (tempo: number) => void }

/** Applies on Enter or on leaving the field, so typing 120 does not pass through 1 and 12. */
export function TempoField({ tempo, onChange }: Props) {
  const [draft, setDraft] = useState<string | null>(null)

  function apply() {
    if (draft) onChange(Number(draft))
    setDraft(null)
  }

  return (
    <label className="tempo">
      Tempo
      <input
        type="number"
        min={MIN_TEMPO}
        max={MAX_TEMPO}
        value={draft ?? tempo}
        onChange={(event) => setDraft(event.target.value)}
        onBlur={apply}
        onKeyDown={(event) => {
          if (event.key === 'Enter') apply()
        }}
      />
    </label>
  )
}
