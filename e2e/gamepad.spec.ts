import { expect, test, type Page } from '@playwright/test'
import { boot } from './ui-helpers'

// A pretend controller: the page polls it exactly as it would a real one.
async function plugIn(page: Page) {
  await page.addInitScript(() => {
    const pad = { index: 0, connected: true, mapping: 'standard', axes: [0, 0], buttons: Array.from({ length: 16 }, () => ({ pressed: false })) }
    Object.assign(window, { __pad: pad })
    navigator.getGamepads = () => [pad as unknown as Gamepad]
  })
}
type PadWindow = typeof window & { __pad: { axes: number[]; buttons: { pressed: boolean }[] } }
const frames = (page: Page) => page.evaluate(() => new Promise<void>((done) => requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(() => done())))))
async function press(page: Page, button: number) {
  await page.evaluate((b) => { (window as PadWindow).__pad.buttons[b]!.pressed = true }, button)
  await frames(page)
  await page.evaluate((b) => { (window as PadWindow).__pad.buttons[b]!.pressed = false }, button)
  await frames(page)
}
async function lean(page: Page, x: number, y: number) {
  await page.evaluate(([ax, ay]) => { (window as PadWindow).__pad.axes = [ax!, ay!] }, [x, y])
  await frames(page)
  await page.evaluate(() => { (window as PadWindow).__pad.axes = [0, 0] })
  await frames(page)
}
const [A, B, X, RB, SELECT, START, CROSS_UP] = [0, 1, 2, 5, 8, 9, 12]

test('a controller builds, upgrades, sends the wave and walks the menu', async ({ page }) => {
  await plugIn(page)
  const errors = await boot(page, 'e2e-pad')
  await page.evaluate(() => window.dispatchEvent(new Event('gamepadconnected')))
  await expect(page.getByTestId('board-notice')).toContainText('Controller ready')

  // Pick the first tower and walk the cursor until a build takes.
  await press(page, RB!)
  const towers = () => page.evaluate(() => window.__harness.getState().towers.length)
  for (let i = 0; i < 10 && await towers() === 0; i++) {
    await lean(page, 0, -1)
    await press(page, A!)
  }
  expect(await towers()).toBe(1)
  expect(await page.evaluate(() => window.__harness.getState().towers[0]!.type)).toBe('arrow')

  // Empty hands, then A on the tower selects it and the cross upgrades it.
  await press(page, B!)
  await press(page, A!)
  await expect(page.getByTestId('tower-panel')).toBeVisible()
  await press(page, CROSS_UP!)
  expect(await page.evaluate(() => window.__harness.getState().towers[0]!.tier)).toBe(2)
  await press(page, B!)

  await press(page, SELECT!)
  expect(await page.evaluate(() => window.__harness.getState().phase)).toBe('build')
  await press(page, X!)
  await expect.poll(() => page.evaluate(() => window.__harness.getState().phase)).toBe('wave')

  // The menu opens, the choice moves, and A presses what it rests on.
  await press(page, START!)
  const menu = page.getByRole('dialog', { name: 'Run menu', exact: true })
  await expect(menu).toBeVisible()
  const first = await page.evaluate(() => document.activeElement?.textContent)
  await lean(page, 0, 1)
  expect(await page.evaluate(() => document.activeElement?.textContent)).not.toBe(first)
  await press(page, B!)
  await expect(menu).toBeHidden()
  expect(errors).toEqual([])
})
