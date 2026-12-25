import type { CataclysmId } from '../engine/types'

// Each cataclysm's mark on a 24-unit grid, on a shattered plate: the relics'
// opposite, in the colour it leaves on the battlefield.
const MARKS: Record<CataclysmId, string> = {
  surge: 'M3 7h10l-3-3 M13 7l-3 3 M6 12h14l-3-3 M20 12l-3 3 M3 17h10l-3-3 M13 17l-3 3',
  juggernaut: 'M6 20v-7l3-4h6l3 4v7 M9 9V5h6v4 M9 14h2 M13 14h2 M3 20h18 M6 16l-3-3 M18 16l3-3',
  swarm: 'M12 9a2.5 2.5 0 1 0 .1 0 M5 4a2 2 0 1 0 .1 0 M19 4a2 2 0 1 0 .1 0 M5 16a2 2 0 1 0 .1 0 M19 16a2 2 0 1 0 .1 0 M7 7l3 3 M17 7l-3 3 M7 16l3-2 M17 16l-3-2',
  dampening: 'M2 9c3-4 5 4 8 0s5 4 8 0 M2 15c3-4 5 4 8 0s5 4 8 0 M20 3L5 21',
  crumbling: 'M8 21V8l2-2h4l1 3-2 3 3 3-2 6 M6 21h12 M18 9l2 1-1 2-2-1z M19 15l2 1-1 2-2-1z M10 12h1',
  ironclad: 'M12 3l8 3v6c0 5-4 8-8 9-4-1-8-4-8-9V6z M12 7v10 M8 10h8 M8 14h8',
}
export const DOOM_COLORS: Record<CataclysmId, string> = {
  surge: '#ffc65c', juggernaut: '#ff6b57', swarm: '#a9dc6a', dampening: '#b58cff', crumbling: '#e2a27c', ironclad: '#86b9e8',
}

export function DoomSigil({ id }: { id: CataclysmId }) {
  return (
    <svg className="relic-sigil doom-sigil" viewBox="0 0 48 48" aria-hidden="true" style={{ '--metal': DOOM_COLORS[id], '--cut': DOOM_COLORS[id], '--well': '#1a0f14' } as React.CSSProperties}>
      <path className="medal" d="M23 1l5 7 9-4-1 9 10 3-6 7 5 8-9 3 1 10-9-2-6 5-4-7-10 3 1-9-8-5 6-6-5-8 9-2 1-9 8 3z" />
      <circle className="well" cx="24" cy="24" r="15" />
      <path className="engraving" d={MARKS[id]} transform="translate(13.2 13.2) scale(0.9)" />
    </svg>
  )
}
