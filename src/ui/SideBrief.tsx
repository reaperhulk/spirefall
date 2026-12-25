import { openPaths } from '../engine/mastery'
import { EnemyPortrait } from './EnemyPortrait'
import { ENEMIES, TOWERS, towerTier } from '../data/content'
import { CHAMPION_TRAITS } from '../engine/champions'
import { nemesisSparks } from '../engine/nemesis'
import { formationGold, FORMATIONS } from '../engine/formations'
import type { previewNextWave } from '../engine/step'
import type { Enemy, EnemyType, RunState, TowerType } from '../engine/types'
import { enemyColor } from './render'
import { outOfReach } from './roadReach'
import { threatsOf } from './threats'
import { towerRole } from './towerCopy'

// The space under the shop on wide screens, and above the board on tall
// phones, answering whatever the player is
// about to ask: what does this tower do, what is that creature, is my defense
// ready for the next wave, and what is still out there.

function TowerBrief({ state, type }: { state: RunState; type: TowerType }) {
  const def = towerTier(type, 1)
  const owned = state.towers.filter((t) => t.type === type).length
  const stats: [string, string][] = []
  if (type === 'mint') stats.push(['Pays', `⛀${def.mintYield} per wave`], ['Paid off after', `${Math.ceil(def.cost / def.mintYield!)} waves`])
  else if (type === 'beacon') stats.push(['Aura', `+${def.auraPct}% damage`], ['Reach', `${def.range / 1000} cells`])
  else {
    stats.push(['Damage', String(def.damage)], ['Fire rate', `${(30 / def.cooldown).toFixed(1)}/s`], ['Range', `${def.range / 1000} cells`], ['DPS', `≈${Math.round((def.damage * 30) / def.cooldown)}`])
    if (def.splashRadius) stats.push(['Splash', `${def.splashRadius / 1000} cells`])
    if (def.chain) stats.push(['Chains to', `${def.chain} foes`])
    if (def.slowFactor) stats.push(['Slows to', `${def.slowFactor}% speed`])
  }
  return (
    <>
      <h3>
        {TOWERS[type].name} <small>{owned > 0 ? `${owned} built` : 'none built'}</small>
      </h3>
      <p>{type === 'mint' ? 'support — pays gold for every wave you clear' : towerRole(type)}</p>
      <dl>
        {stats.map(([k, v]) => (
          <div key={k}>
            <dt>{k}</dt>
            <dd>{v}</dd>
          </div>
        ))}
      </dl>
      {openPaths(state, type).map((spec) => (
        <p key={spec.id} className="brief-spec">
          <b>★ {spec.name}</b> {spec.description}
        </p>
      ))}
    </>
  )
}

function EnemyBrief({ state, enemy }: { state: RunState; enemy: Enemy }) {
  const def = ENEMIES[enemy.type]
  const conditions = [
    enemy.slowTicks > 0 && enemy.slowFactor < 100 ? `slowed to ${enemy.slowFactor}%` : null,
    enemy.slowTicks > 0 && enemy.slowFactor > 100 ? 'hastened' : null,
    enemy.burnTicks > 0 ? 'burning' : null,
    enemy.brittleTicks > 0 ? 'brittle' : null,
    enemy.phased ? 'phased out' : null,
  ].filter((c) => c !== null)
  const facts: [string, string][] = [['Hits Spire for', `${enemy.damage} HP`]]
  if (enemy.armor > 0) facts.push(['Armor', `−${enemy.armor} per hit`])
  if (enemy.shield > 0) facts.push(['Shield', `blocks ≤${enemy.shield}`])
  if (enemy.bounty > 0) facts.push(['Bounty', `⛀${enemy.bounty}`])
  return (
    <>
      <h3 className="with-portrait" style={{ color: enemyColor(enemy.type) }}><EnemyPortrait type={enemy.type} />{enemy.champion ? `${def.name} ${CHAMPION_TRAITS[enemy.champion].title}` : def.name}</h3>
      <div className="brief-hp" role="img" aria-label={`${enemy.hp} of ${enemy.maxHp} health`}>
        <span style={{ width: `${(enemy.hp * 100) / enemy.maxHp}%`, background: enemyColor(enemy.type) }} />
        <b>
          {enemy.hp.toLocaleString()} / {enemy.maxHp.toLocaleString()}
        </b>
      </div>
      <dl>
        {facts.map(([k, v]) => (
          <div key={k}>
            <dt>{k}</dt>
            <dd>{v}</dd>
          </div>
        ))}
      </dl>
      {enemy.champion && <p className="brief-champion">♛ {CHAMPION_TRAITS[enemy.champion].tell} Fell it to ready every ability and charge.</p>}
      {conditions.length > 0 && <p>Now: {conditions.join(', ')}</p>}
      <Readiness state={state} types={[enemy.type]} />
    </>
  )
}

function Readiness({ state, types }: { state: RunState; types: EnemyType[] }) {
  const rows = types.flatMap((type) => threatsOf(state, type).map((threat) => ({ type, ...threat })))
  if (rows.length === 0) return null
  return (
    <ul className="brief-threats">
      {rows.map((row) => (
        <li key={`${row.type}-${row.trait}`} className={row.met ? 'met' : 'unmet'}>
          <span aria-label={row.met ? 'Answered' : 'Unanswered'}>{row.met ? '✓' : '!'}</span>
          <div>
            {types.length > 1 && <b>{ENEMIES[row.type].name}: </b>}
            {row.trait} — <em>{row.answer}</em>
          </div>
        </li>
      ))}
    </ul>
  )
}

export function SideBrief({ state, tower, enemy, preview, place = 'side' }: {
  place?: 'side' | 'board'
  state: RunState
  tower: TowerType | null
  enemy: Enemy | undefined
  preview: ReturnType<typeof previewNextWave>
}) {
  let body
  if (tower) body = <TowerBrief state={state} type={tower} />
  else if (enemy) body = <EnemyBrief state={state} enemy={enemy} />
  else if (preview) {
    const types = Object.keys(preview.counts) as EnemyType[]
    const threats = types.flatMap((type) => threatsOf(state, type))
    const open = threats.filter((t) => !t.met).length
    const idle = outOfReach(state)
    body = (
      <>
        <h3>
          Wave {preview.wave} <small>{state.towers.length === 0 ? 'nothing built yet' : open > 0 ? `${open} threat${open === 1 ? '' : 's'} unanswered` : threats.length > 0 ? 'your defense answers it' : ''}</small>
        </h3>
        {state.phase === 'build' && idle.length > 0 && (
          <p className="brief-idle" data-testid="brief-idle">
            <b>! {idle.length === 1 ? `One ${TOWERS[idle[0]!.type].name} cannot` : `${idle.length} towers cannot`} reach the road.</b> A tower that has never fired sells for all it cost, so move it closer.
          </p>
        )}
        {preview.champion && (
          <p className="brief-champion">
            <b>♛ {preview.champion.name}, {CHAMPION_TRAITS[preview.champion.trait].title}</b> — {ENEMIES[preview.champion.enemy].name}. {CHAMPION_TRAITS[preview.champion.trait].tell} Fell it to ready every ability and charge.
            {preview.champion.nemesis && <> It has broken your Spire {state.nemesis!.wins === 1 ? 'before' : `${state.nemesis!.wins} times`}: felling it pays ✦{nemesisSparks(state.nemesis!)}.</>}
          </p>
        )}
        {threats.length > 0 ? <Readiness state={state} types={types} /> : <p>Plain walkers. Damage along the path is all it takes.</p>}
        {preview.formation && (
          <p className="brief-formation">
            <b>{FORMATIONS[preview.formation].name}:</b> {FORMATIONS[preview.formation].tell}. Clearing it pays {formationGold(state)}% more.
          </p>
        )}
      </>
    )
  } else if (state.phase === 'wave' && state.enemies.length > 0) {
    const field = new Map<EnemyType, { n: number; hp: number; max: number }>()
    for (const e of state.enemies) {
      const row = field.get(e.type) ?? { n: 0, hp: 0, max: 0 }
      field.set(e.type, { n: row.n + 1, hp: row.hp + e.hp, max: row.max + e.maxHp })
    }
    body = (
      <>
        <h3>
          On the field <small>{state.pendingSpawns.length > 0 ? `${state.pendingSpawns.length} still to come` : 'the gate is empty'}</small>
        </h3>
        <ul className="brief-field">
          {[...field].sort((a, b) => b[1].hp - a[1].hp).slice(0, 6).map(([type, row]) => (
            <li key={type}>
              <span>
                <EnemyPortrait type={type} /> {row.n}× {ENEMIES[type].name}
              </span>
              <div className="brief-hp">
                <span style={{ width: `${(row.hp * 100) / row.max}%`, background: enemyColor(type) }} />
              </div>
            </li>
          ))}
        </ul>
      </>
    )
  } else return null
  return (
    <section className={`side-brief at-${place}`} aria-label="Battle brief" data-testid={`${place}-brief`}>
      {body}
    </section>
  )
}
