import { TOWERS, towerTier } from '../data/content'
import { formationPct, towerRangeOnBoard } from '../engine/combat'
import { blockedGrid, canPlaceTower, cellCenter, cellOf, sameCell, cellIndex, distanceField, distSq, pathFrom } from '../engine/grid'
import { getRunMap } from '../engine/mapgen'
import { navigation } from '../engine/navigation'
import { moveCost } from '../engine/step'
import type { CellPos, RunState, Tower, TowerType } from '../engine/types'

export interface PlacementPreview {
  ok: boolean; reason: string; affordable: boolean; range: number
  before: CellPos[]; after: CellPos[]; gained: CellPos[]; lost: CellPos[]
  coverageAdvice: string
  formation: string
  newCoverage: number; supportTargets: number; routeDelta: number
}
// Maps and tower layouts stay stable through ordinary ticks. Economy and
// enemy occupancy are checked fresh; the expensive geometry is reused.
let cachedKey = ''
let cachedMap: ReturnType<typeof getRunMap> | null = null
let cached: Omit<PlacementPreview,'ok'|'reason'|'affordable'> | null = null
let cachedValidity={ok:false,reason:''}
let cachedField: Int32Array = new Int32Array()
/** What a tower here would change. `moving` carries one that already stands. */
export function placementPreview(state: RunState, type: TowerType, cell: CellPos, moving?: Tower): PlacementPreview {
  const others = moving ? state.towers.filter(t => t.id !== moving.id) : state.towers
  const price = moving ? moveCost(state, moving) : towerTier(type,1).cost
  const map = getRunMap(state)
  const ghost: Tower = moving ? {...moving,cell} : {id:-1,type,tier:1,spec:null,enhance:0,cell,cooldown:0,targeting:'first',kills:0,damageDealt:0,shots:0}
  const range = type === 'beacon' ? towerTier(type,ghost.tier).range : towerRangeOnBoard(state,map,ghost)
  const key = `${moving ? `m${moving.id}` : ''}${state.assault?.breach ? `b${state.assault.fromWave}` : ''}${state.activeBoon}${type}:${cell.cx},${cell.cy}|${state.vow}|${state.relics.join(',')}|${state.towers.map(t => `${t.id}:${t.cell.cx},${t.cell.cy}:${t.type}:${t.tier}:${t.spec}`).join(';')}`
  if (!cached || map !== cachedMap || key !== cachedKey) {
    cachedValidity=moving && sameCell(moving.cell,cell) ? {ok:false,reason:'it already stands there'} : canPlaceTower({...state,towers:others,enemies:[]},map,cell,type)
    // Second Front: the other gate's road counts as road too.
    const breach = state.assault?.breach
    const withBreach = (main: CellPos[], along: Int32Array): CellPos[] => {
      if (!breach || along[cellIndex(map,breach)]! < 0) return main
      const known = new Set(main.map(c => cellIndex(map,c)))
      return [...main,...[breach,...pathFrom(map,along,breach)].filter(c => !known.has(cellIndex(map,c)))]
    }
    const now = navigation(map,state.towers)
    const before = withBreach(now.path,now.field)
    const field = distanceField(map,blockedGrid(map,others,TOWERS[type].laid ? undefined : cell))
    cachedField=field
    const after = field[cellIndex(map,map.spawn)]! < 0 ? [] : withBreach([map.spawn,...pathFrom(map,field,map.spawn)],field)
    const reach = (towers: Tower[]) => towers.filter(t => !TOWERS[t.type].support).map(t => ({at:cellCenter(t.cell),range:towerRangeOnBoard(state,map,t)}))
    const standing = reach(state.towers), staying = moving ? reach([...others,ghost]) : standing
    const covered = (path: CellPos[], combat = standing) => path.filter(c => combat.some(t => distSq(cellCenter(c),t.at) <= t.range*t.range))
    const oldCovered = covered(before), newCovered = covered(after,staying)
    const oldSet = new Set(oldCovered.map(c => cellIndex(map,c))), newSet = new Set(newCovered.map(c => cellIndex(map,c)))
    const at = cellCenter(cell)
    const unique = after.filter(c => !newSet.has(cellIndex(map, c)) && distSq(cellCenter(c), at) <= range * range)
    const final = new Set(after.slice(Math.floor(after.length * 0.7)).map(c => cellIndex(map, c)))
    const rearGain = unique.filter(c => final.has(cellIndex(map, c))).length
    const coverageAdvice = rearGain > 0 ? `Protects ${rearGain} exposed cells on the final approach.` : unique.length > 0 ? `Adds ${unique.length} previously uncovered route cells.` : 'Overlaps existing coverage; useful for concentrated damage.'
    cached = {coverageAdvice,formation:formationAdvice(moving ? {...state,towers:others} : state,ghost),range,before,after,gained:newCovered.filter(c => !oldSet.has(cellIndex(map,c))),lost:oldCovered.filter(c => !newSet.has(cellIndex(map,c))),newCoverage:TOWERS[type].support ? 0 : after.filter(c => distSq(cellCenter(c),at) <= range*range).length,supportTargets:type === 'beacon' ? others.filter(t => !TOWERS[t.type].support && distSq(cellCenter(t.cell),at) <= range*range).length : 0,routeDelta:after.length-before.length}
    cachedKey=key; cachedMap=map
  }
  let validation=cachedValidity
  if (TOWERS[type].laid) return {...cached,...validation,affordable:state.gold>=price}
  if(validation.ok && state.enemies.some(e=>sameCell(cellOf(e.pos),cell))) validation={ok:false,reason:'cell occupied by enemy'}
  else if(validation.ok && state.enemies.some(e=>cachedField[cellIndex(map,cellOf(e.pos))]===-1)) validation={ok:false,reason:'would trap an enemy'}
  return {...cached,...validation,affordable:state.gold>=price}
}
// Lone Sentinel and Phalanx make the ground around a tower part of its price.
function formationAdvice(state: RunState, ghost: Tower): string {
  const board = {...state,towers:[...state.towers,ghost]}
  const own = TOWERS[ghost.type].support ? 0 : formationPct(board,ghost)
  let others = 0
  for (const t of state.towers) if (!TOWERS[t.type].support) others += formationPct(board,t) - formationPct(state,t)
  const signed = (n: number) => `${n > 0 ? '+' : '−'}${Math.abs(n)}%`
  return `${own > 0 ? ` Formation: ${signed(own)} damage here.` : ''}${others !== 0 ? ` Neighbours: ${signed(others)} damage in all.` : ''}`
}
export function moveSummary(p: PlacementPreview, type: TowerType, cost: number): string {
  if (!p.ok) return `Cannot move here: ${p.reason}.`
  const reach = type === 'beacon' ? `Aura reaches ${p.supportTargets} combat towers.` : TOWERS[type].support ? '' : p.newCoverage === 0 ? 'Too far away: from here it cannot reach the road.' : `It covers ${p.newCoverage} route cells here.`
  return `${p.affordable ? '' : 'Not enough gold. '}Move for ⛀${cost}. ${reach}${p.formation} Route ${p.routeDelta >= 0 ? '+' : ''}${p.routeDelta} cells. The whole defense: ${p.gained.length} covered cells gained, ${p.lost.length} lost.`
}
export function placementSummary(p: PlacementPreview, type: TowerType): string {
  if (!p.ok) return `Cannot build: ${p.reason}.`
  const budget = p.affordable ? '' : 'Not enough gold. '
  if (type === 'spikes') return `${budget}${p.newCoverage > 0 ? `The horde walks over this plate now. ${p.coverageAdvice.startsWith('Overlaps') ? 'Your other towers cover it too.' : 'No other tower covers this stretch.'}` : 'Nothing walks here now: lay it on the road.'}${p.formation} Never blocks the route.`
  const role = type === 'mint' ? 'Mint produces income; no attack coverage.' : type === 'beacon' ? `Aura reaches ${p.supportTargets} combat towers.` : `New tower covers ${p.newCoverage} route cells.`
  if (!TOWERS[type].support && p.newCoverage === 0) return `${budget}Too far away: from here it cannot reach the road.${p.formation}`
  return `${budget}${role} ${TOWERS[type].support ? '' : p.coverageAdvice}${p.formation} Route ${p.routeDelta >= 0 ? '+' : ''}${p.routeDelta} cells. Existing defense: ${p.gained.length} covered cells gained, ${p.lost.length} lost.`
}
