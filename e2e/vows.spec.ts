import { expect, test } from '@playwright/test'
import { boot } from './ui-helpers'

test('a vow is offered from the second run, sworn in the plan, and lasts', async ({ page }) => {
  const errors = await boot(page, 'e2e-vows')
  await expect(page.getByTestId('vow-offer')).toHaveCount(0)
  await page.evaluate(() => {
    const h = window.__harness
    h.dispatch({ type: 'start_wave' })
    h.fastForward(3)
    h.dispatch({ type: 'abandon_run' })
    h.fastForward(0.1)
  })
  await page.getByTestId('next-run').first().click()
  await page.getByTestId('vow-offer').click()
  const vows = page.getByRole('region', { name: 'Take a vow' }).getByRole('button')
  await expect(vows).toHaveCount(3)
  const name = await vows.first().locator('b').textContent()
  await vows.first().click()
  await expect(page.getByTestId('vow-offer')).toHaveCount(0)
  await page.getByTestId('open-plan').click()
  await expect(page.getByTestId('vow-held')).toContainText(name!)
  await page.keyboard.press('Escape')
  await page.evaluate(() => {
    const h = window.__harness
    h.dispatch({ type: 'abandon_run' })
    h.fastForward(0.1)
  })
  await expect(page.getByTestId('run-over').getByTestId('summary-vow')).toContainText(name!)
  expect(errors).toEqual([])
})
