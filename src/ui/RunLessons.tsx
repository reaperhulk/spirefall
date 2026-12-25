import { ENEMIES } from '../data/content'
import type { EnemyType, RunSummary } from '../engine/types'
import { EnemyPortrait } from './EnemyPortrait'
import { enemyColor } from './render'
import { adviceFor } from './runAdvice'

export function RunLessons({ summary, owns }: { summary: RunSummary; owns: (tower: 'tesla' | 'lance') => boolean }) {
  const leaks = summary.leaks ?? []
  const totals = new Map<EnemyType, number>()
  for (const leak of leaks) totals.set(leak.enemy, (totals.get(leak.enemy) ?? 0) + leak.damage)
  const ordered = [...totals].filter(([, damage]) => damage > 0).sort((a, b) => b[1] - a[1])
  if (!ordered.length) return <p className="run-flavor">No recorded leaks. An abandoned run may end before the defense is tested.</p>
  const undefended = summary.kills === 0 && Object.keys(summary.damageByTower).length === 0
  const [culprit, most] = ordered[0]!
  return (
    <section className="run-lessons" aria-label="Defense review">
      <h3>What broke through</h3>
      <div className="lesson">
        <EnemyPortrait type={culprit} />
        {undefended ? (
          <p><strong>Nothing stood in their way.</strong> Pick a tower with your gold, then a cell beside the road. The first wave waits until you send it.</p>
        ) : <p><strong style={{ color: enemyColor(culprit) }}>{ENEMIES[culprit].name}</strong> caused the most Spire damage. {adviceFor(culprit, owns)}</p>}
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
