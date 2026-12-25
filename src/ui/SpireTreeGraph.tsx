import { useEffect, useRef, useState } from 'react'
import {
  BRANCH_BLURBS,
  BRANCH_GATES,
  BRANCH_NAMES,
  META_BRANCHES,
  META_TREE,
  metaNode,
  metaNodeEffect,
  type MetaBranch,
  type MetaNodeDef,
  type MetaUpgradeId,
} from '../data/metaTree'
import { branchSpend, glassforgeDamageBonus, isNodeUnlocked, keystoneConflict, metaLevel, metaUpgradeCost } from '../engine/meta'
import type { MetaState } from '../engine/types'

// The Spire Tree as a graph. SVG rather than canvas on purpose: every node is
// a real focusable button, so keyboard navigation, screen readers and
// getByTestId all work exactly as they do everywhere else in the app.
//
// Coordinates are authored in the data (0-100 in both axes, `wide` and
// `compact` layouts); this file only stretches that square to the shape of
// the screen, so labels and prices have room around every node.

// What each node is, engraved on its face: 24-unit strokes, like the relics.
const GLYPHS: Record<MetaUpgradeId, string> = {
  tower_damage: 'M5 19L18 6 M14 5h5v5 M5 14l5 5',
  tower_damage_2: 'M4 15L15 4 M11 3h5v5 M9 21L20 10 M16 9h5v5',
  tower_damage_3: 'M3 12l9-9 M12 21l9-9 M6 18L18 6 M13 5h6v6',
  spire_hp: 'M12 3l8 3v6c0 5-4 8-8 9-4-1-8-4-8-9V6z',
  crit_chance: 'M12 5a7 7 0 1 0 .1 0 M12 2v6 M12 16v6 M2 12h6 M16 12h6',
  battle_hardened: 'M12 3l2.6 5.8 6.4.7-4.8 4.3 1.4 6.2-5.6-3.2L6.4 20l1.4-6.2L3 9.5l6.4-.7z',
  unlock_tesla: 'M13 2L6 13h5l-1 9 8-12h-5z',
  unlock_lance: 'M4 20L15 9 M15 9l1-5 4 4-5 1 M4 15l5 5',
  ks_glassforge: 'M12 2l7 9-7 11L5 11z M5 11h14 M12 2l-3 9 3 11 3-11z',
  ks_bastion: 'M4 21V7h4v3h2.5V7h3v3H16V7h4v14z M10 21v-5h4v5',
  starting_gold: 'M4 11h16v9H4z M4 11c0-7 16-7 16 0 M12 13v3',
  gold_income: 'M5 8c0-4 14-4 14 0s-14 4-14 0 M5 8v8c0 4 14 4 14 0V8 M5 12c0 4 14 4 14 0',
  magnet_reach: 'M6 4v8a6 6 0 0 0 12 0V4h-4v8a2 2 0 0 1-4 0V4z M6 8h4 M14 8h4',
  spire_magnet: 'M8 9v5a4 4 0 0 0 8 0V9 M8 11h2 M14 11h2 M3 9c0-9 18-9 18 0 M12 20v2',
  unlock_mint: 'M12 5a7 7 0 1 0 .1 0 M12 8.5v7 M9.5 12h5',
  unlock_beacon: 'M12 3c1 4 5 5 5 9a5 5 0 0 1-10 0c0-3 2-3 2-6 2 1 3 2 3 4 M6 21h12',
  spark_gain: 'M12 2l2.5 7.5L22 12l-7.5 2.5L12 22l-2.5-7.5L2 12l7.5-2.5z',
  relic_cartography: 'M3 6l6-2 6 2 6-2v14l-6 2-6-2-6 2z M9 4v14 M15 6v14',
  deep_reserves: 'M13 3L7 12h4l-1 7 6-9h-4z M4 21h16',
  unlock_gold_rush: 'M3 17l6-6 4 4 8-9 M16 6h5v5',
  unlock_bulwark: 'M4 5h16v7c0 5-4 8-8 9-4-1-8-4-8-9z M12 5v16 M4 12h16',
  ks_patron: 'M12 21l-8-8c-3-5 4-10 8-5 4-5 11 0 8 5z M9 12h6 M12 9v6',
  ks_treasury: 'M4 4l14 14 M20 4L6 18 M4 15l5 5 M20 15l-5 5',
  ks_executioner: 'M9 21L15 4 M13 3c5-1 8 3 7 8-3-2-6-2-9-1z',
  ks_conductor: 'M7 18a2.5 2.5 0 1 0 .1 0 M10 19V5l9-2v13 M17 16a2 2 0 1 0 .1 0',
  quick_hands: 'M12 6a7 7 0 1 0 .1 0 M12 9v4l3 2 M10 2h4 M2 9h3 M1 13h3',
  steady_aim: 'M2 12c5-8 15-8 20 0-5 8-15 8-20 0 M12 9a3 3 0 1 0 .1 0',
  wave_skip: 'M3 5l8 7-8 7z M13 5l8 7-8 7z',
}

const ROOT = { wide: { x: 53, y: 93 }, compact: { x: 50, y: 4 } }

// Node radius and the viewBox padding around the authored 0-100 space.
const R = 4.1
const PAD = 8
const STRETCH = { wide: { x: 2.05, y: 1.02 }, compact: { x: 1, y: 1.5 } }

function place(at: { x: number; y: number }, compact: boolean): { x: number; y: number } {
  const by = compact ? STRETCH.compact : STRETCH.wide
  return { x: at.x * by.x, y: at.y * by.y }
}

export type NodeState =
  | 'locked' // branch gate unpaid
  | 'affordable' // buyable right now
  | 'unaffordable' // open, but the sparks aren't there
  | 'owned' // has levels, more to buy
  | 'maxed'
  | 'keystone-out' // a rival keystone is held

export function nodeState(meta: MetaState, node: MetaNodeDef): NodeState {
  const cost = metaUpgradeCost(meta, node.id)
  if (cost === null) return 'maxed'
  if (!isNodeUnlocked(meta, node.id)) return 'locked'
  if (keystoneConflict(meta, node.id) !== null) return 'keystone-out'
  if (meta.sparks >= cost) return 'affordable'
  return metaLevel(meta, node.id) > 0 ? 'owned' : 'unaffordable'
}

function pos(node: MetaNodeDef, compact: boolean): { x: number; y: number } {
  return place(compact ? node.compact : node.wide, compact)
}

function rootPos(compact: boolean): { x: number; y: number } {
  return place(compact ? ROOT.compact : ROOT.wide, compact)
}

// Wide fans out, so straight lines read fine. Stacked (compact) they would
// be long diagonals crossing every row between parent and child, so those
// route as right-angle traces instead — circuit board, not spaghetti.
// Every node between this one and the Spire. Selecting a node lights its
// whole lineage, which is how a player learns what a node actually costs to
// reach — the tree teaches its own shape.
function lineageOf(id: MetaUpgradeId): Set<MetaUpgradeId> {
  const chain = new Set<MetaUpgradeId>()
  let cursor: MetaUpgradeId | undefined = id
  while (cursor !== undefined) {
    chain.add(cursor)
    cursor = metaNode(cursor).parent
  }
  return chain
}

// Ambient embers: fixed positions and phases, so the background has life
// without a random number anywhere near it.
const EMBERS = [
  { x: 12, y: 84, d: 11, delay: 0 },
  { x: 34, y: 92, d: 14, delay: 2.5 },
  { x: 58, y: 88, d: 12, delay: 5 },
  { x: 78, y: 94, d: 15, delay: 1.2 },
  { x: 92, y: 80, d: 13, delay: 3.8 },
  { x: 46, y: 96, d: 16, delay: 6.4 },
]

function edgePath(from: { x: number; y: number }, to: { x: number; y: number }, compact: boolean): string {
  if (!compact) return `M ${from.x} ${from.y} L ${to.x} ${to.y}`
  const midY = from.y + (to.y - from.y) * 0.55
  return `M ${from.x} ${from.y} V ${midY} H ${to.x} V ${to.y}`
}

// Narrow screens get the authored `compact` coordinates — the same graph,
// stacked instead of fanned. One component, one dataset, two shapes; the
// alternative (a separate mobile list) is two things to keep true.
function useCompactLayout(): boolean {
  const [compact, setCompact] = useState(
    () => typeof window !== 'undefined' && window.matchMedia('(max-width: 700px)').matches,
  )
  useEffect(() => {
    const mq = window.matchMedia('(max-width: 700px)')
    const onChange = (e: MediaQueryListEvent): void => setCompact(e.matches)
    // No sync setState here: the state initializer already read the query,
    // and re-reading it in the effect only cascades an extra render.
    mq.addEventListener('change', onChange)
    return () => mq.removeEventListener('change', onChange)
  }, [])
  return compact
}

export function SpireTreeGraph({
  meta,
  onBuy,
  onRespec,
  compact: forceCompact,
}: {
  meta: MetaState
  onBuy: (id: MetaUpgradeId) => void
  onRespec?: ((id: MetaUpgradeId) => void) | undefined
  compact?: boolean
}) {
  const autoCompact = useCompactLayout()
  const compact = forceCompact ?? autoCompact
  const [selected, setSelected] = useState<MetaUpgradeId | null>(null)
  // Edges that are currently carrying charge outward from a purchase, and the
  // nodes that charge is about to reveal. Purely presentational.
  const [charging, setCharging] = useState<MetaUpgradeId[]>([])
  const [struck, setStruck] = useState<MetaUpgradeId | null>(null)
  // What the last purchase cost, floating off the node it bought.
  const [spent, setSpent] = useState<{ id: MetaUpgradeId; cost: number; key: number } | null>(null)
  const spendKey = useRef(0)
  // Nodes already open when the screen appears are not news: only a purchase
  // made here may play the reveal.
  const [openAtStart] = useState(
    () => new Set<MetaUpgradeId>(META_TREE.filter((n) => isNodeUnlocked(meta, n.id)).map((n) => n.id)),
  )
  const prevUnlocked = useRef(openAtStart)
  const timers = useRef<number[]>([])

  useEffect(() => {
    const pending = timers.current
    return () => {
      for (const t of pending) window.clearTimeout(t)
    }
  }, [])

  // Whenever a purchase opens something new, run charge down the lines that
  // lead to it: the spend visibly travels outward and unveils what it bought.
  useEffect(() => {
    const open = new Set<MetaUpgradeId>()
    for (const node of META_TREE) if (isNodeUnlocked(meta, node.id)) open.add(node.id)
    const revealed = [...open].filter((id) => !prevUnlocked.current.has(id))
    prevUnlocked.current = open
    if (revealed.length > 0) {
      // Deferred rather than set synchronously in the effect: this is an
      // animation cue, not render-critical state, and a sync setState here
      // cascades a second render for every purchase.
      const start = window.setTimeout(() => setCharging(revealed), 0)
      const stop = window.setTimeout(() => setCharging([]), 900)
      timers.current.push(start, stop)
    }
  }, [meta])

  const handleBuy = (id: MetaUpgradeId): void => {
    const cost = metaUpgradeCost(meta, id) ?? 0
    onBuy(id)
    setStruck(id)
    setSpent({ id, cost, key: spendKey.current++ })
    const t = window.setTimeout(() => setStruck(null), 460)
    const t2 = window.setTimeout(() => setSpent(null), 900)
    timers.current.push(t, t2)
  }

  const root = rootPos(compact)
  const detail = selected === null ? null : metaNode(selected)
  const lineage = selected === null ? new Set<MetaUpgradeId>() : lineageOf(selected)

  return (
    <div className="tree-graph-wrap" data-testid="tree-graph">
      <svg
        className="tree-graph"
        viewBox={compact ? `-2 -4 104 200` : `${-PAD} 0 ${205 + PAD * 2} 104`}
        role="group"
        aria-label="The Spire Tree"
      >
        <defs>
          <radialGradient id="pool-iron"><stop offset="0%" className="pool-iron-a" /><stop offset="100%" className="pool-stop-b" /></radialGradient>
          <radialGradient id="pool-gold"><stop offset="0%" className="pool-gold-a" /><stop offset="100%" className="pool-stop-b" /></radialGradient>
          <radialGradient id="pool-ash"><stop offset="0%" className="pool-ash-a" /><stop offset="100%" className="pool-stop-b" /></radialGradient>
          {META_BRANCHES.map((branch) => (
            <linearGradient key={branch} id={`branch-${branch}`} x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" className={`grad-${branch}-a`} />
              <stop offset="100%" className={`grad-${branch}-b`} />
            </linearGradient>
          ))}
        </defs>

        {/* Atmosphere, behind everything: a colour pool per branch so each
            one owns a region of the canvas, plus embers drifting up from the
            Spire's fires. Decoration only — nothing here is a state tell. */}
        {!compact &&
          (['iron', 'gold', 'ash'] as const).map((branch, i) => (
            <circle
              key={`pool-${branch}`}
              className="tree-pool"
              cx={[41, 111, 176][i]}
              cy={52}
              r={46}
              fill={`url(#pool-${branch})`}
            />
          ))}
        {EMBERS.map((e, i) => (
          <circle
            key={`ember-${i}`}
            className="tree-ember"
            cx={place(e, compact).x}
            cy={place(e, compact).y}
            r={0.5}
            style={{ animationDuration: `${e.d}s`, animationDelay: `${e.delay}s` }}
          />
        ))}

        {/* Edges first, so nodes sit on top of their own lines. */}
        {META_TREE.map((node) => {
          // Stacked, only the first branch sits under the Spire; trunks to the
          // others would run straight through its nodes.
          if (compact && node.parent === undefined && node.branch !== 'iron') return null
          const from = node.parent === undefined ? root : pos(metaNode(node.parent), compact)
          const to = pos(node, compact)
          const open = isNodeUnlocked(meta, node.id)
          const live = metaLevel(meta, node.id) > 0
          const pulls = nodeState(meta, node) === 'affordable'
          return (
            <g key={`edge-${node.id}`}>
              <path
                className={`tree-edge${open ? ' open' : ''}${live ? ' live' : ''}${lineage.has(node.id) ? ' lineage' : ''}${pulls ? ' affordable-target' : ''} edge-${node.branch}`}
                d={edgePath(from, to, compact)}
                data-testid={`edge-${node.id}`}
              />
              {charging.includes(node.id) && (
                <path className={`tree-edge-charge edge-${node.branch}`} d={edgePath(from, to, compact)} />
              )}
            </g>
          )
        })}

        {/* The Spire itself: the root every branch hangs from. */}
        <circle className="tree-root" cx={root.x} cy={root.y} r={R * 0.95} />
        <text className="tree-root-label" x={root.x + R * 1.6} y={root.y + 1}>
          THE SPIRE
        </text>

        {META_TREE.map((node) => {
          const state = nodeState(meta, node)
          const level = metaLevel(meta, node.id)
          const cost = metaUpgradeCost(meta, node.id)
          const p = pos(node, compact)
          const revealing = charging.includes(node.id)
          return (
            <g
              key={node.id}
              className={`tree-gnode state-${state} branch-${node.branch}${node.keystone === true ? ' is-keystone' : ''}${revealing ? ' revealing' : ''}${struck === node.id ? ' struck' : ''}${lineage.has(node.id) ? ' lineage' : ''}${selected === node.id ? ' selected' : ''}`}
              transform={`translate(${p.x} ${p.y})`}
            >
              {/* The hit target is a real button so focus and keys work. */}
              <circle className="tree-gnode-halo" r={R * 1.45} />
              {node.keystone === true ? (
                // A diamond by geometry, not by a CSS transform: the punch
                // and reveal animations both animate `transform`, and a
                // rotation there gets clobbered the moment one fires.
                <polygon
                  className="tree-gnode-face keystone-face"
                  points={`0,${-R * 1.25} ${R * 1.25},0 0,${R * 1.25} ${-R * 1.25},0`}
                />
              ) : (
                <circle className="tree-gnode-face" r={R} />
              )}
              {/* Progress arc: how far into this node you are, read at a
                  glance instead of parsed from "4/8". */}
              {node.maxLevel > 1 && level > 0 && (
                <circle
                  className="tree-gnode-arc"
                  r={R * 1.18}
                  strokeDasharray={`${(level / node.maxLevel) * 2 * Math.PI * R * 1.18} 999`}
                  transform="rotate(-90)"
                />
              )}
              <circle
                className="tree-gnode-hit"
                r={R * 1.7}
                data-testid={`gnode-${node.id}`}
                tabIndex={0}
                role="button"
                aria-label={`${node.name} — ${state}${cost === null ? '' : `, ${cost} Sparks`}`}
                onClick={() => setSelected(node.id)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault()
                    setSelected(node.id)
                  }
                }}
              />
              <text className="tree-gnode-label" y={R * 1.95} textAnchor="middle">
                {node.short}
                {level > 0 && level < node.maxLevel && <tspan className="tree-gnode-lv">{` ${level}/${node.maxLevel}`}</tspan>}
              </text>
              {/* The price is the question this screen answers, so it is on
                  the node rather than one click away. */}
              {cost !== null && state !== 'locked' && state !== 'keystone-out' && (
                <text className="tree-gnode-price" y={R * 1.95 + 3} textAnchor="middle">
                  ✦{cost.toLocaleString()}
                </text>
              )}
              {spent !== null && spent.id === node.id && (
                <text key={spent.key} className="tree-gnode-spent" y={-R * 2.6} textAnchor="middle">
                  −✦{spent.cost}
                </text>
              )}
              {state === 'keystone-out' ? (
                <text className="tree-gnode-lv" y={0.95} textAnchor="middle">×</text>
              ) : (
                <path className="tree-gnode-glyph" d={GLYPHS[node.id]} transform="scale(0.21) translate(-12 -12)" />
              )}
            </g>
          )
        })}
      </svg>

      <div className="tree-branch-keys">
        {META_BRANCHES.map((branch: MetaBranch) => (
          <span key={branch} className={`tree-key branch-${branch}`} data-testid={`key-${branch}`}>
            <span className="tree-key-name"><i /><b>{BRANCH_NAMES[branch]}</b> {BRANCH_BLURBS[branch]}</span>
            <span className="tree-key-spent">✦{branchSpend(meta, branch).toLocaleString()} spent</span>
            <GateMeter meta={meta} branch={branch} />
          </span>
        ))}
      </div>

      {detail !== null && (
        <div className="tree-detail" data-testid="tree-detail">
          <button className="tree-detail-close" data-testid="tree-detail-close" onClick={() => setSelected(null)}>
            ✕
          </button>
          <strong>{detail.name}</strong>
          <span className="tree-detail-desc">{detail.description}</span>
          {detail.id === 'ks_glassforge' && <span>With your current Honed Edge: +{glassforgeDamageBonus(meta)}% tower damage.</span>}
          <DetailBody meta={meta} node={detail} onBuy={handleBuy} onRespec={onRespec} />
        </div>
      )}
    </div>
  )
}

// How close this branch is to its next gate. A bar is a goal with a shape;
// "spend ✦180 more" is arithmetic you have to do yourself.
function GateMeter({ meta, branch }: { meta: MetaState; branch: MetaBranch }) {
  const spend = branchSpend(meta, branch)
  const next = ([2, 3] as const).find((tier) => spend < BRANCH_GATES[tier])
  if (next === undefined) return <em className="tree-gate-meter done">all tiers open</em>
  const pct = Math.min(100, Math.round((spend / BRANCH_GATES[next]) * 100))
  return (
    <span className="tree-gate-meter">
      <span className="tree-gate-fill" style={{ width: `${pct}%` }} />
      <b>✦{(BRANCH_GATES[next] - spend).toLocaleString()} more opens tier {next}</b>
    </span>
  )
}

function DetailBody({
  meta,
  node,
  onBuy,
  onRespec,
}: {
  meta: MetaState
  node: MetaNodeDef
  onBuy: (id: MetaUpgradeId) => void
  onRespec?: ((id: MetaUpgradeId) => void) | undefined
}) {
  const level = metaLevel(meta, node.id)
  const cost = metaUpgradeCost(meta, node.id)
  const state = nodeState(meta, node)
  const now = metaNodeEffect(node.id, level)
  const next = cost === null ? null : metaNodeEffect(node.id, level + 1)
  const rival = keystoneConflict(meta, node.id)
  return (
    <>
      {node.keystone && level > 0 && (
        <button className="ghost-btn" data-testid={`respec-${node.id}`} disabled={!onRespec} onClick={() => onRespec?.(node.id)}>
          {onRespec ? 'Respec · full Spark refund' : 'Respec between runs'}
        </button>
      )}
      {now !== null && (
        <span className="tree-detail-effect">
          Now: {now}
          {next !== null && (
            <>
              {' '}
              → <em>next: {next}</em>
            </>
          )}
        </span>
      )}
      <span className="tree-detail-level">
        Level {level}/{node.maxLevel}
      </span>
      {state === 'locked' && (
        <span className="tree-detail-gate" data-testid="detail-gate">
          Locked — spend ✦{BRANCH_GATES[node.tier] - branchSpend(meta, node.branch)} more in{' '}
          {BRANCH_NAMES[node.branch]}
        </span>
      )}
      {rival !== null && (
        <span className="tree-detail-gate">{metaNode(rival).name} is taken — respec it to switch</span>
      )}
      <button
        className="buy-btn tree-detail-buy"
        data-testid={`buy-${node.id}`}
        disabled={state !== 'affordable'}
        onClick={() => onBuy(node.id)}
      >
        {cost === null ? 'MAX' : state === 'locked' ? '🔒' : `✦ ${cost}`}
      </button>
    </>
  )
}
