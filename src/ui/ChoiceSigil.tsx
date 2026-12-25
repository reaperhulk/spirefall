import type { DoctrineId } from '../data/doctrines'
import type { BoonId } from '../data/content'
import type { AssaultId } from '../engine/campaign'
import type { VowId } from '../engine/types'

// The run's standing choices, engraved like the relics on a 24-unit grid: a
// banner for an assault, a shield for a doctrine, a wax seal for a vow.
const ASSAULT_MARKS: Record<AssaultId, string> = {
  iron_column: 'M5 20V9h14v11 M5 13h14 M9 9V4h6v5 M12 13v7',
  swift_swarm: 'M3 6h8l-2-2 M9 12h11l-3-3 M20 12l-3 3 M3 18h8l-2-2 M4 12h1',
  sky_raid: 'M12 8v9 M12 10C8 3 4 5 2 9c4-1 6 1 7 4 M12 10c4-7 8-5 10-1-4-1-6 1-7 4 M10 20l2-3 2 3',
  night_march: 'M15 3a9 9 0 1 0 6 13A8 8 0 0 1 15 3z M18 6h.01 M21 10h.01',
  blood_price: 'M12 3c4 6 6 8 6 12a6 6 0 0 1-12 0c0-4 2-6 6-12z M9 15a3 3 0 0 0 3 3',
  second_front: 'M6 8a3 3 0 1 0 .1 0 M6 17a3 3 0 1 0 .1 0 M10 11h5l3 3 M10 20h5l3-4 M21 15h-4',
}
const DOCTRINE_MARKS: Record<DoctrineId, string> = {
  shatter: 'M12 3l7 7-7 11-7-11z M5 10h14 M12 3l-2 7 2 11 2-11z',
  siege: 'M12 5a7 7 0 1 0 .1 0 M12 2v5 M12 17v5 M2 12h5 M17 12h5 M12 12h.01',
  storm: 'M13 2L6 13h5l-1 9 8-12h-5z M3 6h3 M18 20h3',
  war_economy: 'M9 6a5 5 0 1 0 .1 0 M9 9v4 M15 13h6v8h-6z M15 17h6 M18 13v8',
}
const VOW_MARKS: Record<VowId, string> = {
  borrowed_gold: 'M10 8a6 6 0 1 0 .1 0 M10 11v6 M8 14h4 M20 3v7 M17 7l3 3 3-3',
  forced_march: 'M8 3v10l-3 5h9l5 2v-4l-7-4V3z M5 21h14',
  chosen_few: 'M5 20V10l3-3 3 3v10z M13 20V10l3-3 3 3v10z M3 20h18 M12 2v3',
  long_watch: 'M2 12c5-8 15-8 20 0-5 8-15 8-20 0 M12 9a3 3 0 1 0 .1 0',
  open_hand: 'M7 21l-4-8 2-1 3 3V4h2v7h1V2h2v9h1V3h2v8h1V6h2v10l-3 5z',
  bare_walls: 'M3 21V10h4V7h3v3h4V7h3v3h4v11z M9 21v-6h6v6',
}

const BOON_MARKS: Record<BoonId, string> = {
  sharpened: 'M5 19L17 7l2-4 2 2-4 2L7 21z M4 15l5 5',
  swift: 'M12 4a8 8 0 1 0 8 8 M12 8v4l3 2 M15 4h5v5',
  frosted: 'M12 3v18 M4 7.5l16 9 M20 7.5l-16 9 M9 4l3 3 3-3 M9 20l3-3 3 3',
  bounty: 'M12 5a7 7 0 1 0 .1 0 M12 8.5v7 M9.5 10.5h4 M10 13.5h4',
  clear_air: 'M2 12c5-8 15-8 20 0-5 8-15 8-20 0 M12 9a3 3 0 1 0 .1 0',
  keen_edge: 'M12 2l2.5 7.5L22 12l-7.5 2.5L12 22l-2.5-7.5L2 12l7.5-2.5z',
  rust: 'M12 3l8 3v6c0 5-4 8-8 9-4-1-8-4-8-9V6z M12 3l-2 6 4 3-3 9',
  masons: 'M3 20h18v-5H3z M7 15v-5h10v5 M12 15v5 M10 10V5h7',
}
/** The small mark on a blessing's button. */
export function BoonMark({ id }: { id: BoonId }) {
  return <svg className="boon-mark" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={BOON_MARKS[id]} /></svg>
}

type Choice = { kind: 'assault'; id: AssaultId } | { kind: 'doctrine'; id: DoctrineId } | { kind: 'vow'; id: VowId }

const SHAPES = {
  assault: 'M8 3h32v36l-16-7-16 7z',
  doctrine: 'M24 2l18 6v14c0 12-8 19-18 24C14 41 6 34 6 22V8z',
  vow: 'M24 2l5 4 6-1 3 6 6 3-1 6 4 4-4 5 1 6-6 3-3 6-6-1-5 4-5-4-6 1-3-6-6-3 1-6-4-5 4-4-1-6 6-3 3-6 6 1z',
}

export function ChoiceSigil(choice: Choice) {
  const mark = choice.kind === 'assault' ? ASSAULT_MARKS[choice.id] : choice.kind === 'doctrine' ? DOCTRINE_MARKS[choice.id] : VOW_MARKS[choice.id]
  return (
    <svg className={`relic-sigil choice-sigil ${choice.kind}`} viewBox="0 0 48 48" aria-hidden="true">
      <path className="medal" d={SHAPES[choice.kind]} />
      <path className="engraving" d={mark} transform={choice.kind === 'assault' ? 'translate(13 7) scale(0.92)' : 'translate(12 11)'} />
    </svg>
  )
}
