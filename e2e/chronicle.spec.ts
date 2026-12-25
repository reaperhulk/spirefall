import { expect, test } from '@playwright/test'
import { boot } from './ui-helpers'

test('the Chronicle opens from the menu and from the keyboard, and keeps the record', async ({ page }) => {
  const errors = await boot(page, 'e2e-chronicle')
  await page.evaluate(() => {
    const h = window.__harness
    h.dispatch({ type: 'start_wave' })
    h.fastForward(3)
    h.dispatch({ type: 'abandon_run' })
    h.fastForward(0.1)
  })
  await page.getByTestId('next-run').first().click()
  await page.keyboard.press('Escape')
  await page.getByTestId('open-chronicle').click()
  const chronicle = page.getByTestId('chronicle')
  await expect(chronicle.getByTestId('records')).toContainText('Runs1')
  await expect(chronicle.getByTestId('map-records').getByRole('listitem')).toHaveCount(6)
  await expect(chronicle.getByTestId('history-spark').getByRole('listitem')).toHaveCount(1)
  await expect(chronicle.getByTestId('achievements')).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(chronicle).toHaveCount(0)
  await page.keyboard.press('h')
  await expect(chronicle).toBeVisible()
  await page.getByTestId('chronicle-close').click()
  await expect(chronicle).toHaveCount(0)
  expect(errors).toEqual([])
})
