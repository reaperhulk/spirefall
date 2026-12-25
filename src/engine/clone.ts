import type { RunState } from './types'

// Cheap deep clone of RunState (much faster than structuredClone, which
// matters when bots simulate hundreds of thousands of ticks in CI).
export function cloneRun(s: RunState): RunState {
  return {
    ...s,
    ...(s.waveStats ? { waveStats: { ...s.waveStats } } : {}),
    ...(s.assault ? { assault: { ...s.assault, ...(s.assault.breach ? { breach: { ...s.assault.breach } } : {}) } } : {}),
    ...(s.nemesis ? { nemesis: { ...s.nemesis } } : {}),
    ...(s.shrine ? { shrine: { ...s.shrine, cell: { ...s.shrine.cell } } } : {}),
    ...(s.peddler ? { peddler: { cell: { ...s.peddler.cell }, wares: s.peddler.wares.map((w) => ({ ...w })) } } : {}),
    ...(s.wavesByTower ? { wavesByTower: { ...s.wavesByTower } } : {}),
    ...(s.cairns ? { cairns: [...s.cairns] } : {}),
    ...(s.assaultsOutlasted ? { assaultsOutlasted: [...s.assaultsOutlasted] } : {}),
    ...(s.leaks ? { leaks: s.leaks.slice() } : {}),
    rng: {
      waves: { ...s.rng.waves },
      combat: { ...s.rng.combat },
      relics: { ...s.rng.relics },
      boons: { ...s.rng.boons },
    },
    towers: s.towers.map((t) => ({ ...t, cell: { ...t.cell } })),
    enemies: s.enemies.map((e) => ({
      ...e,
      pos: { ...e.pos },
      targetCell: e.targetCell ? { ...e.targetCell } : null,
    })),
    pendingSpawns: s.pendingSpawns.map((p) => ({ ...p })),
    abilities: { ...s.abilities },
    ...(s.rampart ? { rampart: { ...s.rampart } } : {}),
    relics: [...s.relics],
    cataclysms: [...s.cataclysms],
    trials: [...s.trials],
    damageByTower: { ...s.damageByTower },
    hpByWave: [...s.hpByWave],
    repairsThisWave: s.repairsThisWave,
    killsByEnemy: { ...s.killsByEnemy },
    relicOffer: s.relicOffer ? [...s.relicOffer] : null,
    cataclysmOffer: s.cataclysmOffer ? [...s.cataclysmOffer] : null,
    boonOffer: s.boonOffer ? [...s.boonOffer] : null,
    beamTarget: s.beamTarget ? { ...s.beamTarget } : null,
    coins: s.coins.map((c) => ({ ...c, pos: { ...c.pos } })),
    collectAt: s.collectAt ? { ...s.collectAt } : null,
    availableTowers: [...s.availableTowers],
    mods: { ...s.mods },
  }
}
