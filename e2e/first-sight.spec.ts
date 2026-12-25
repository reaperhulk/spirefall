import { expect, test } from '@playwright/test'
import { boot } from './ui-helpers'

test('a creature is marked new, introduced once on the board, and never again', async ({ page }) => {
  const errors = await boot(page, 'e2e-first-sight')
  await expect(page.getByTestId('preview-unit-swarmling')).toContainText('New')
  await page.getByTestId('start-wave').click()
  const card = page.getByTestId('new-foe')
  await expect(card).toBeVisible()
  const first = await card.locator('b').textContent()
  await card.getByRole('button', { name: 'Dismiss' }).click()
  await expect(card.filter({ hasText: first! })).toHaveCount(0)
  await page.evaluate(() => window.__harness.fastForward(20))
  const met = await page.evaluate(() => JSON.parse(localStorage.getItem('spirefall-met')!) as string[])
  expect(met).toContain('swarmling')
  await page.reload()
  await page.getByTestId('playfield').waitFor()
  await page.evaluate(() => window.__harness.newRun('e2e-first-sight-2'))
  await expect(page.getByTestId('preview-unit-swarmling')).not.toContainText('New')
  expect(errors).toEqual([])
})
