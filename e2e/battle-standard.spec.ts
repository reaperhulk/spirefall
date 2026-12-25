import { expect, test } from '@playwright/test'

test('the Battle Standard is earned from contracts, planted by key and on the board', async ({ page }) => {
  await page.goto('/?seed=standard-e2e')
  await page.getByTestId('playfield').waitFor()
  await expect(page.getByTestId('ability-battle_standard')).toHaveCount(0)
  // An account that owns Bulwark but not Gold Rush: every key keeps its own.
  await page.evaluate(() => {
    const s = window.__harness.getState()
    s.abilities = { meteor: 0, frost_nova: 0, bulwark: 0, battle_standard: 0 }
    s.spireHp = s.spireMaxHp = 1000
    window.__harness.dispatch({ type: 'start_wave' })
  })
  await expect(page.getByTestId('ability-bulwark').locator('kbd')).toHaveText('F')
  await page.keyboard.press('f')
  await expect.poll(() => page.evaluate(() => window.__harness.getState().bulwarkTicks)).toBeGreaterThan(0)
  await page.keyboard.press('d')
  await expect(page.getByTestId('ability-battle_standard')).toHaveClass(/selected/)
  await page.getByTestId('playfield').click({ position: { x: 200, y: 150 } })
  await expect.poll(() => page.evaluate(() => window.__harness.getState().standard?.ticks ?? 0)).toBeGreaterThan(0)
})
