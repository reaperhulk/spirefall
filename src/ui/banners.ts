// The cloth that flies from the Spire. Each is won with an achievement and
// worn by choice; none of them does anything but look the part.

export interface Banner {
  id: string
  name: string
  /** The achievement that earns it; null for the one everybody starts with. */
  earnedBy: string | null
  field: string
  charge: string
  /** How the second color lies on the first. */
  cut: 'plain' | 'halves' | 'bend' | 'cross' | 'sun' | 'bars' | 'bolt' | 'eye'
}

export const BANNERS: readonly Banner[] = [
  { id: 'watch', name: 'The Old Watch', earnedBy: null, field: '#36a9b1', charge: '#36a9b1', cut: 'plain' },
  { id: 'cycle', name: 'The Broken Cycle', earnedBy: 'first_victory', field: '#a93440', charge: '#ffd67a', cut: 'sun' },
  { id: 'tempered', name: 'Tempered Steel', earnedBy: 'tempered', field: '#5d6b7c', charge: '#e8eef6', cut: 'bend' },
  { id: 'oath', name: 'Oathkeeper', earnedBy: 'oathkeeper', field: '#5a3f94', charge: '#dcc8ff', cut: 'bars' },
  { id: 'two_gates', name: 'Two Gates', earnedBy: 'both_ways', field: '#2f5fa8', charge: '#d8574a', cut: 'halves' },
  { id: 'storm', name: 'Stormrider', earnedBy: 'stormrider', field: '#20293f', charge: '#8fd0ff', cut: 'bolt' },
  { id: 'wanderer', name: 'Worldwalker', earnedBy: 'worldwalker', field: '#2f7a4d', charge: '#f2ead0', cut: 'cross' },
  { id: 'phoenix', name: 'Ascendant', earnedBy: 'ascendant', field: '#e07a2f', charge: '#fff0c0', cut: 'sun' },
  { id: 'dark', name: 'Eyes Shut', earnedBy: 'in_the_dark', field: '#111319', charge: '#f0f2f8', cut: 'eye' },
  { id: 'stars', name: 'Constellation', earnedBy: 'constellation', field: '#1c2a5e', charge: '#f7e6a1', cut: 'sun' },
  { id: 'unbroken', name: 'Unbroken', earnedBy: 'unbroken', field: '#f2efe4', charge: '#c9a24a', cut: 'cross' },
]

export const bannerOf = (id: string): Banner => BANNERS.find((b) => b.id === id) ?? BANNERS[0]!
export const bannerOpen = (banner: Banner, earned: readonly string[]): boolean => banner.earnedBy === null || earned.includes(banner.earnedBy)

/** A swallow-tailed pennant with its hoist at (x, y), `flutter` pixels of wind. */
export function drawPennant(g: CanvasRenderingContext2D, banner: Banner, x: number, y: number, w: number, h: number, flutter: number): void {
  const cloth = (): void => {
    g.beginPath()
    g.moveTo(x, y)
    g.lineTo(x + w, y + h * 0.12 + flutter)
    g.lineTo(x + w * 0.76, y + h * 0.5 + flutter)
    g.lineTo(x + w, y + h * 0.88 + flutter)
    g.lineTo(x, y + h)
    g.closePath()
  }
  g.save()
  cloth()
  g.fillStyle = banner.field
  g.fill()
  g.clip()
  g.fillStyle = banner.charge
  g.strokeStyle = banner.charge
  g.lineWidth = h * 0.18
  const [mx, my] = [x + w * 0.36, y + h * 0.5 + flutter * 0.4]
  g.beginPath()
  switch (banner.cut) {
    case 'plain':
      break
    case 'halves':
      g.rect(x, my, w, h)
      g.fill()
      break
    case 'bend':
      g.moveTo(x, y)
      g.lineTo(x + w * 0.72, y + h * 1.1)
      g.stroke()
      break
    case 'bars':
      for (const at of [0.24, 0.5, 0.76]) g.rect(x + w * at - h * 0.07, y - h, h * 0.14, h * 3)
      g.fill()
      break
    case 'cross':
      g.rect(x, my - h * 0.09, w, h * 0.18)
      g.rect(x + w * 0.32 - h * 0.09, y - h, h * 0.18, h * 3)
      g.fill()
      break
    case 'sun':
      g.arc(mx, my, h * 0.2, 0, Math.PI * 2)
      g.fill()
      g.lineWidth = h * 0.07
      g.beginPath()
      for (let i = 0; i < 8; i++) {
        const a = (i * Math.PI) / 4
        g.moveTo(mx + Math.cos(a) * h * 0.26, my + Math.sin(a) * h * 0.26)
        g.lineTo(mx + Math.cos(a) * h * 0.4, my + Math.sin(a) * h * 0.4)
      }
      g.stroke()
      break
    case 'bolt':
      for (const [px, py] of [[0.12, -0.42], [-0.18, 0.08], [0.02, 0.08], [-0.12, 0.44], [0.22, -0.08], [0.02, -0.08]] as const) g.lineTo(mx + px * h, my + py * h)
      g.fill()
      break
    case 'eye':
      g.lineWidth = h * 0.09
      g.moveTo(mx - h * 0.4, my)
      g.quadraticCurveTo(mx, my + h * 0.42, mx + h * 0.4, my)
      for (const lash of [-0.2, 0, 0.2]) {
        g.moveTo(mx + lash * h, my + h * 0.2)
        g.lineTo(mx + lash * h * 1.3, my + h * 0.38)
      }
      g.stroke()
      break
  }
  // A fold of shade where the wind lifts it.
  g.fillStyle = '#00000026'
  g.fillRect(x + w * 0.52, y - h, w * 0.12, h * 3)
  g.restore()
  g.strokeStyle = '#d0b66e'
  g.lineWidth = 0.9
  cloth()
  g.stroke()
}
