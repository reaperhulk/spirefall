import { expect, test } from '@playwright/test'
import { boot } from './ui-helpers'

test('contracts stand after the first run, swap once, announce themselves and pay', async ({ page }) => {
  const errors = await boot(page, 'e2e-contracts')
  await expect(page.getByTestId('contracts')).toHaveCount(0)
  const loseRun = () =>
    page.evaluate(() => {
      const h = window.__harness
      while (h.snapshot().phase !== 'defeat') {
        if (h.getState().phase === 'build') h.dispatch({ type: 'start_wave' })
        h.fastForward(120)
      }
    })
  await loseRun()
  await page.getByTestId('tab-next').click()
  const board = page.getByTestId('run-over').getByTestId('contracts').getByRole('listitem')
  await expect(board).toHaveCount(3)
  const names = () => board.locator('b').allTextContents()
  const before = await names()
  await board.nth(1).getByRole('button').click()
  await expect(board.nth(1).locator('b')).not.toHaveText(before[1]!)
  const after = await names()
  expect([after[0], after[2]]).toEqual([before[0], before[2]])
  await expect(board.nth(0).getByRole('button')).toBeDisabled()

  // The next run carries the board beside the shop, and says when one is met.
  await page.evaluate(() => {
    window.__harness.getMeta().contracts = [{ id: 'purist', target: 1, sparks: 55 }]
  })
  await page.getByTestId('next-run').click()
  await expect(page.getByTestId('contract-purist')).toContainText('0/1')
  await page.evaluate(() => {
    const h = window.__harness
    h.getState().spireHp = 200
    h.getState().spireMaxHp = 200
    h.dispatch({ type: 'start_wave' })
    h.fastForward(120)
  })
  await expect(page.getByTestId('board-notice')).toContainText('Contract met: Purist')
  await expect(page.getByTestId('contract-purist')).toContainText('met')
  await page.evaluate(() => window.__harness.dispatch({ type: 'abandon_run' }))
  await expect(page.getByTestId('contracts-paid')).toContainText('Purist +✦55')
  expect(errors).toEqual([])
})
