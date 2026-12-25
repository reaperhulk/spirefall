import { expect, test } from '@playwright/test'
import { boot } from './ui-helpers'

test('the peddler sells a ware once, and the cart leaves with the next wave', async ({ page }) => {
  const errors = await boot(page, 'e2e-peddler')
  await page.addInitScript(() => {
    const save = JSON.parse(localStorage.getItem('spirefall-save')!)
    if (save.run.waresBought) return
    save.run.gold = 400
    save.run.peddler = {
      cell: { cx: 12, cy: 7 },
      wares: [{ ware: 'relic', price: 300, relic: 'longsight' }, { ware: 'mortar', price: 90 }, { ware: 'loaded_dice', price: 900 }],
    }
    delete save.recording
    localStorage.setItem('spirefall-save', JSON.stringify(save))
  })
  await page.evaluate(() => window.dispatchEvent(new Event('pagehide')))
  await page.reload()
  const before = await page.getByTestId('playfield').waitFor().then(() => page.evaluate(() => window.__harness.getState()))
  await page.getByTestId('peddler-here').click()
  await expect(page.getByTestId('ware-2')).toBeDisabled()
  await expect(page.getByTestId('ware-2')).toContainText('500 short')
  await page.getByTestId('ware-1').click()
  await expect(page.getByTestId('ware-1')).toContainText('Sold')
  await expect(page.getByTestId('peddler-gold')).toContainText('310')
  await page.getByTestId('peddler-close').click()
  const after = await page.evaluate(() => window.__harness.getState())
  expect(after.spireMaxHp).toBe(before.spireMaxHp + 4)
  await page.evaluate(() => { window.__harness.dispatch({ type: 'start_wave' }); window.__harness.fastForward(0.1) })
  await expect(page.getByTestId('peddler-here')).toBeHidden()
  expect(errors).toEqual([])
})
