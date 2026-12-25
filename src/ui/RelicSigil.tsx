import { RELICS } from '../data/content'
import type { RelicId } from '../engine/types'

// Each relic's engraving on a 24-unit grid, struck on a medal in its rarity's
// metal: a relic should be recognized before its name is read.
const SIGILS: Record<RelicId, string> = {
  piercing_arrows: 'M4 20L19 5 M13 5h6v6 M4 14v6h6',
  heavy_powder: 'M12 9a6 6 0 1 0 .1 0 M12 9V6l3-2 M17 3l2-1 M18 5h2',
  winters_grip: 'M12 3v18 M4 7.5l16 9 M20 7.5l-16 9 M9 4l3 3 3-3 M9 20l3-3 3 3',
  golden_touch: 'M11 8a6 6 0 1 0 .1 0 M11 11v6 M9 14h4 M19 2v5 M16.5 4.5h5',
  overcharge: 'M13 2L6 13h5l-1 9 8-12h-5z',
  spark_siphon: 'M4 5h16l-6 7v7l-4 2v-9z M12 1v2',
  glass_cannon: 'M3 15l11-8 4 5-11 7z M7 17a2.5 2.5 0 1 0 .1 0 M18 5l3-2 M19 9h3',
  overclock: 'M12 5a8 8 0 1 0 .1 0 M12 8v5l4 2 M10 2h4',
  bounty_banner: 'M5 21V3h14l-3 4 3 4H5',
  mint_condition: 'M5 8c0-4 14-4 14 0s-14 4-14 0 M5 8v8c0 4 14 4 14 0V8 M5 12c0 4 14 4 14 0',
  stoneskin: 'M12 3l8 3v6c0 5-4 8-8 9-4-1-8-4-8-9V6z M8 10l4-2 1 4 3 1',
  keen_sights: 'M2 12c5-8 15-8 20 0-5 8-15 8-20 0 M12 9a3 3 0 1 0 .1 0',
  executioners_seal: 'M6 21L15 5 M10 6c2-4 8-4 10 0l-6 7c0-4-1-6-4-7',
  fortune_idol: 'M5 5h14v14H5z M9 9h.01 M15 15h.01 M12 12h.01 M15 9h.01 M9 15h.01',
  quickdraw: 'M3 8h9 M2 12h8 M3 16h9 M14 5l7 7-7 7',
  longsight: 'M3 13l12-6 2 4-12 6z M15 7l4-2 3 6-4 2 M9 15l-3 6 M11 14l3 7',
  field_medicine: 'M9 4h6v5h5v6h-5v5H9v-5H4V9h5z',
  deep_pockets: 'M9 3h6l-2 4c5 2 7 6 7 9 0 5-16 5-16 0 0-3 2-7 7-9z M12 12v5',
  echo_chamber: 'M12 11a1 1 0 1 0 .1 0 M8 8c-2 2-2 6 0 8 M16 8c2 2 2 6 0 8 M5 5c-4 4-4 10 0 14 M19 5c4 4 4 10 0 14',
  colossus: 'M9 3h6v5H9z M5 10h14v6h-4v5h-2v-4h-2v4H9v-5H5z',
  last_stand: 'M9 5l3-3 3 3v10H9z M6 15h12 M12 15v5 M3 21h18',
  ricochet_strings: 'M3 5l9 13 8-11 M14 7h6v6',
  cinder_shells: 'M12 3c1 4 6 6 6 11a6 6 0 0 1-12 0c0-3 2-4 2-7 2 1 3 2 4 4 1-2 1-5 0-8z',
  shatterheart: 'M12 20L4 12c-3-5 4-10 8-5 4-5 11 0 8 5z M12 7l-2 4 4 2-2 4',
  storm_coils: 'M6 3h12 M6 21h12 M7 6c13 0 13 4 0 4 13 0 13 4 0 4 13 0 13 4 0 4',
  deadeye_sigil: 'M12 5a7 7 0 1 0 .1 0 M12 2v6 M12 16v6 M2 12h6 M16 12h6',
  golden_ledger: 'M12 6v15 M12 6C9 3 5 4 3 5v14c4-1 7 0 9 2 M12 6c3-3 7-2 9-1v14c-4-1-7 0-9 2',
  prism_lens: 'M12 5l7 13H5z M1 11l7 1 M15 10l7-3 M16 12h6 M17 14l5 3',
  duelists_oath: 'M4 4l14 14 M20 4L6 18 M4 15l5 5 M20 15l-5 5',
  shatter: 'M12 3l7 5-2 9-5 4-5-4-2-9z M12 3l-1 8 6 6 M11 11L5 8',
  lone_sentinel: 'M10 21V9l2-4 2 4v12z M4 21h16 M3 5l2 2 M21 5l-2 2 M12 1v1',
  phalanx: 'M3 8h5v10H3z M9.5 8h5v10h-5z M16 8h5v10h-5z M5.5 3v5 M12 3v5 M18.5 3v5',
  burning_glass: 'M10 4a6 6 0 1 0 .1 0 M14 14l6 7 M10 7v6 M7 10h6',
  headsmans_due: 'M9 21L15 4 M13 3c5-1 8 3 7 8-3-2-6-2-9-1z M3 6h4 M3 10h3',
  caravan: 'M3 14c0-9 18-9 18 0z M3 14v3h18v-3 M7 17a2 2 0 1 0 .1 0 M17 17a2 2 0 1 0 .1 0 M12 7v7',
  soul_harvest: 'M7 21L15 4 M15 4C9 2 4 5 3 9c4-2 8-2 11-1',
}

export function RelicSigil({ id }: { id: RelicId }) {
  return (
    <svg className={`relic-sigil rarity-${RELICS[id].rarity}`} viewBox="0 0 48 48" aria-hidden="true">
      <path className="medal" d="M24 2l16 6 6 16-6 16-16 6-16-6-6-16L8 8z" />
      <circle className="well" cx="24" cy="24" r="16.5" />
      <path className="engraving" d={SIGILS[id]} transform="translate(12 12)" />
    </svg>
  )
}
