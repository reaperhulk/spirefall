import { ENEMIES } from '../data/content'
import type { EnemyType, RunSummary } from '../engine/types'
import { EnemyPortrait } from './EnemyPortrait'
import { enemyColor } from './render'

// What to do about the creature that did the most harm.
const ADVICE: Partial<Record<EnemyType, string>> = {
  runner: 'Early speed beats thin cover. Put an Arrow and a Cannon where the road bends, and Frost behind them.',
  swarmling: 'Crowds want splash. Cannons where they bunch, or Tesla down the line, clear them faster than single shots.',
  brute: 'Armor shrugs off small hits. Cannons, Snipers and Lances get through it.',
  healer: 'Target healers before they restore the front line.',
  sapper: 'Overcharge a jammed tower to free it, and reach Sappers with towers that outrange their throw.',
  herald: 'Fell the Hornbearer first: its followers slow to a crawl when it drops. Frost silences the horn.',
  splitter: 'Break Amalgams early, so their shards still have a road to walk under your guns.',
  splitling: 'Shards come from Amalgams. Break those early, and keep splash near the Spire for what is left.',
  wraith: 'Wraiths slip out of reach in turns. Spread towers along the road so something is ready when they return.',
  carrier: 'A Broodmother keeps hatching while it lives. Snipers, Lances and the beam end it sooner.',
  thornhog: 'Thornhogs roll once half dead. Have Frost cover the spot where your guns wound them.',
  rimestrider: 'No cold slows a Rimestrider. Trade some Frost for guns, or give it a longer road.',
  slagback: 'Fissures mend Slagbacks. Build your heaviest fire on ground the fissures do not reach.',
  cliff_ram: 'Rams gather speed on straight road. Add corners to the maze, and Frost on what straights remain.',
  riftshade: 'Riftshades keep their veil until a bridge. Hold your best guns for the crossings and the far side.',
  shellback: 'A Shellback sheds six hits of any size. Quick towers strip it; let the big guns fire second.',
  boss_final: 'Save command charges for the Sovereign’s exposed core; Frost and splash contain its escort.',
}

function adviceFor(type: EnemyType): string {
  const def = ENEMIES[type]
  return ADVICE[type]
    ?? (type.startsWith('boss') ? 'Hold the guardian in overlapping Frost and heavy-fire lanes; use its scouting report to prepare for the signature attack.'
      : def.flying ? 'Extend Arrow, Tesla, Sniper or Lance coverage along the direct air route.'
      : def.shield > 0 ? 'Bring heavier hits or shield-piercing Snipers; rapid chip damage is blocked.'
      : 'Cover the late route and overlap Frost with damage towers; check the next-wave report before sending.')
}

export function RunLessons({ summary }: { summary: RunSummary }) {
  const leaks = summary.leaks ?? []
  const totals = new Map<EnemyType, number>()
  for (const leak of leaks) totals.set(leak.enemy, (totals.get(leak.enemy) ?? 0) + leak.damage)
  const ordered = [...totals].filter(([, damage]) => damage > 0).sort((a, b) => b[1] - a[1])
  if (!ordered.length) return <p className="run-flavor">No recorded leaks. An abandoned run may end before the defense is tested.</p>
  const [culprit, most] = ordered[0]!
  return (
    <section className="run-lessons" aria-label="Defense review">
      <h3>What broke through</h3>
      <div className="lesson">
        <EnemyPortrait type={culprit} />
        <p><strong style={{ color: enemyColor(culprit) }}>{ENEMIES[culprit].name}</strong> caused the most Spire damage. {adviceFor(culprit)}</p>
      </div>
      <ul className="leak-tally">
        {ordered.map(([type, damage]) => (
          <li key={type}>
            <EnemyPortrait type={type} />
            <span>{ENEMIES[type].name}</span>
            <i><b style={{ width: `${(damage * 100) / most}%`, background: enemyColor(type) }} /></i>
            <strong>{damage} HP</strong>
          </li>
        ))}
      </ul>
      <details>
        <summary>Leak timeline · {leaks.length} arrivals</summary>
        <ol>{leaks.map((leak, i) => <li key={i}>Wave {leak.wave}, {Math.floor(leak.tick / 30)}s · {ENEMIES[leak.enemy].name} · −{leak.damage} HP</li>)}</ol>
      </details>
    </section>
  )
}
