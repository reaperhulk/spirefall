import { expect, test } from '@playwright/test'
import { boot, chooseTower, clickCell } from './ui-helpers'

test('Spikes are laid on the road with a click and leave the route alone', async ({ page }) => {
  const errors = await boot(page, 'spikes')
  const before = await page.evaluate(() => window.__harness.getMapInfo().path)
  const at = before[5]!
  await chooseTower(page, 'shop-spikes')
  await clickCell(page, at.cx, at.cy)
  await expect.poll(() => page.evaluate(() => window.__harness.getState().towers.map((t) => t.type))).toEqual(['spikes'])
  expect(await page.evaluate(() => window.__harness.getMapInfo().path)).toEqual(before)
  // It draws blood when the wave comes over it.
  await page.evaluate(() => {
    window.__harness.dispatch({ type: 'start_wave' })
    window.__harness.fastForward(20)
  })
  await expect.poll(() => page.evaluate(() => window.__harness.getState().damageByTower.spikes ?? 0)).toBeGreaterThan(0)
  expect(errors).toEqual([])
})

test('the tower card offers both paths before the numbers on a phone', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await boot(page, 'spikes')
  const at = (await page.evaluate(() => window.__harness.getMapInfo().path))[5]!
  await page.evaluate((cell) => {
    const h = window.__harness
    h.getState().gold = 9000
    h.dispatch({ type: 'place_tower', tower: 'spikes', cell })
  }, at)
  await expect.poll(() => page.evaluate(() => window.__harness.getState().towers.length)).toBe(1)
  await page.evaluate(() => {
    const h = window.__harness
    const { id } = h.getState().towers[0]!
    h.dispatch({ type: 'upgrade_tower', id })
    h.dispatch({ type: 'upgrade_tower', id })
  })
  await clickCell(page, at.cx, at.cy)
  await expect(page.getByTestId('spec-caltrops')).toBeInViewport({ ratio: 1 })
  await expect(page.getByTestId('spec-mantrap')).toBeInViewport({ ratio: 1 })
  await page.getByTestId('spec-mantrap').click()
  await expect(page.getByTestId('tower-panel')).toContainText('Mantrap')
})
