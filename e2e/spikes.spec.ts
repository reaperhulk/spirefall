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
