// The selected tower's card: what it is, what it does now, and how its career
// is going. The buttons under it (upgrade, overcharge, sell) stay in App.
import {
  MINT_VETERANCY_TIERS, mintStars, OVERCHARGE_DAMAGE_PCT, specForTower, towerInvested, TOWERS, towerTier,
  VETERANCY_TIERS, veterancyStars,
} from '../data/content'
import { MASTERY_WAVES, openPaths, rules18 } from '../engine/mastery'
import { canSpecialize, specializationCost } from '../engine/campaign'
import { towerCritChancePct } from '../engine/combat'
import { towerName } from '../data/towerNames'
import type { RunState, Tower } from '../engine/types'
import { TowerPortrait } from './TowerPortrait'
import { towerRole } from './towerCopy'
import { towerStats } from './towerStats'
import type { TowerSpecId } from '../data/content'

const cells = (millicells: number): string => (millicells / 1000).toFixed(1)

function Stat({ label, value, note }: { label: string; value: string; note?: string }) {
  return <div className="tower-stat" title={note}><b>{value}</b><small>{label}</small></div>
}

export function TowerCard({ state, tower, waves, onSpecialize }: { state: RunState; tower: Tower; waves: number; onSpecialize: (spec: TowerSpecId) => void }) {
  const def = TOWERS[tower.type]
  const spec = tower.spec !== null ? specForTower(tower.type, tower.spec) : null
  const mint = tower.type === 'mint'
  const name = towerName(state.seed, tower)
  const earned = tower.earned ?? 0
  const stars = mint ? mintStars(earned) : veterancyStars(tower.kills)
  const ladder = mint ? MINT_VETERANCY_TIERS : VETERANCY_TIERS
  const done = mint ? earned : tower.kills
  const next = ladder[stars]
  const from = stars > 0 ? ladder[stars - 1]! : 0
  const total = Object.values(state.damageByTower).reduce((sum, n) => sum + (n ?? 0), 0)
  const share = total > 0 ? Math.round((tower.damageDealt * 100) / total) : 0
  return (
    <>
      <header className="tower-card-head">
        <TowerPortrait type={tower.type} tier={tower.tier} spec={tower.spec} />
        <div>
          <h3>
            {name ?? def.name}
            {tower.enhance > 0 && <em> +{tower.enhance}</em>}
          </h3>
          <span className="tower-card-rank" aria-label={`Tier ${tower.tier}`}>
            {[1, 2, 3].map((t) => <i key={t} className={t <= tower.tier ? 'on' : ''} />)}
            {name && `${def.name} · `}{spec ? spec.name : `Tier ${tower.tier}`}
          </span>
        </div>
      </header>
      {/* The one decision waiting here comes before the numbers. */}
      {canSpecialize(state, tower) && openPaths(state, tower.type).map((sp) => {
        const cost = specializationCost(state, tower, sp.id)
        return (
          <button key={sp.id} className="ghost-btn spec-btn" data-testid={`spec-${sp.id}`} disabled={state.gold < cost} onClick={() => onSpecialize(sp.id)}>
            <b>★ {sp.name}</b> <span className="cost">⛀ {cost}</span>
            <small>{sp.description}</small>
          </button>
        )
      })}
      {canSpecialize(state, tower) && rules18(state) && openPaths(state, tower.type).length === 2 && <p className="mastery-note" data-testid="mastery-note">A third path opens after {MASTERY_WAVES} waves cleared with one of these standing: {Math.min(MASTERY_WAVES, waves)} so far.</p>}
      {(tower.jamTicks ?? 0) > 0 && <p className="jam-note">Jammed for {(tower.jamTicks! / 30).toFixed(1)}s. Overcharge frees it now.</p>}
      {def.support ? <SupportStats tower={tower} earned={earned} /> : <CombatStats state={state} tower={tower} />}
      {tower.type !== 'beacon' && (
        <div className="tower-career" data-testid="tower-stats">
          <span>
            {stars > 0 && <b className="vet-stars" title={`Veterancy: stars at ${ladder.join(', ')} ${mint ? 'gold' : 'kills'}`}>{'★'.repeat(stars)} </b>}
            {mint ? `⛀ ${earned} minted` : `${tower.kills} kills · ${tower.damageDealt.toLocaleString()} dmg dealt${share > 0 ? ` (${share}%)` : ''}`}
          </span>
          {next !== undefined && (
            <span className="tower-career-bar" title={`Next star at ${next}`}><i style={{ width: `${Math.min(100, ((done - from) * 100) / (next - from))}%` }} /></span>
          )}
        </div>
      )}
      {!def.support && <p className="tower-air-note">{towerRole(tower.type)}</p>}
    </>
  )
}

function SupportStats({ tower, earned }: { tower: Tower; earned: number }) {
  if (tower.type === 'beacon') {
    const { auraPct, range } = towerTier('beacon', tower.tier)
    return (
      <div className="tower-stats-grid">
        <Stat label="damage aura" value={`+${auraPct}%`} note="To towers in range. Auras do not stack." />
        <Stat label="cells reach" value={cells(range)} />
      </div>
    )
  }
  const invested = towerInvested('mint', tower.tier)
  return (
    <div className="tower-stats-grid">
      <Stat label="gold per wave" value={`${towerTier('mint', tower.tier).mintYield}`} />
      <Stat label={earned >= invested ? 'paid off ✓' : 'paid back'} value={`${Math.min(100, Math.floor((earned * 100) / invested))}%`} note={`⛀ ${earned} earned of ⛀ ${invested} invested`} />
    </div>
  )
}

function CombatStats({ state, tower }: { state: RunState; tower: Tower }) {
  const { breakdown: b, rate, ratePct, dps, range } = towerStats(state, tower)
  const spec = tower.spec !== null ? specForTower(tower.type, tower.spec) : null
  const crit = towerCritChancePct(state, tower)
  return (
    <>
      <div className="tower-stats-grid four">
        <Stat label="damage" value={`${b.effective}`} note={`Base ${b.base}`} />
        <Stat label="per sec" value={rate.toFixed(1)} note="Shots per second" />
        <Stat label="DPS" value={`${dps}`} />
        <Stat label="range" value={cells(range)} note="In cells" />
      </div>
      {(b.parts.length > 0 || ratePct > 0 || spec !== null || tower.overcharged || crit > 0) && (
        <ul className="dmg-breakdown" data-testid="dmg-breakdown">
          {b.parts.map((p) => <li key={p.source}><b>{p.pct > 0 ? '+' : ''}{p.pct}%</b> {p.source}</li>)}
          {b.specPct !== 100 && <li><b>×{(b.specPct / 100).toFixed(2)}</b> {spec?.name} (tier 3 path)</li>}
          {tower.spec === 'capacitor' && <li><b>×3</b> every 4th shot, Capacitor (tier 3 path)</li>}
          {tower.overcharged && <li><b>×{OVERCHARGE_DAMAGE_PCT / 100}</b> next shot, Overcharged</li>}
          {ratePct > 0 && <li><b>+{ratePct}%</b> fire rate, Quickdraw (relic)</li>}
          {crit > 0 && <li><b>{crit}%</b> crit chance</li>}
        </ul>
      )}
    </>
  )
}
