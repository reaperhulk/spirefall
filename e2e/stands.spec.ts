import { expect, test } from '@playwright/test'
import { boot, clickMenu } from './ui-helpers'

const here = () => {
  const s = window.__harness.getState()
  return { seed: s.seed, wave: s.wave, towers: s.towers.length, gold: s.gold }
}

test('a run waits while a last stand is fought, through a reload, and comes back as it was', async ({ page }) => {
  const errors = await boot(page, 'e2e-stands')
  await page.evaluate(() => {
    const h = window.__harness
    for (let i = 0; i < 40 && h.getState().towers.length === 0; i++) {
      h.dispatch({ type: 'place_tower', tower: 'arrow', cell: { cx: 3 + (i % 8), cy: 3 + Math.floor(i / 8) } })
      h.fastForward(0.1)
    }
  })
  const mine = await page.evaluate(here)
  expect(mine.towers).toBe(1)

  await clickMenu(page, 'open-stands')
  await page.getByTestId('stand-rookery').click()
  await expect(page.getByTestId('stands-panel')).toContainText('Nothing here walks')
  await page.getByTestId('stand-begin').click()
  await expect(page.getByTestId('wave-label')).toContainText('Wave 0/3 · The Rookery')

  // The stand itself is what a reload brings back; the run still waits.
  await page.evaluate(() => window.dispatchEvent(new Event('pagehide')))
  await page.reload()
  await expect(page.getByTestId('wave-label')).toContainText('The Rookery')
  await page.evaluate(() => {
    window.__harness.dispatch({ type: 'start_wave' })
    window.__harness.fastForward(120)
  })
  await expect(page.getByTestId('stand-result')).toContainText('The Rookery: lost')
  await expect(page.getByTestId('stand-leave')).toHaveText('Return to your run')
  await page.getByTestId('stand-leave').click()
  expect(await page.evaluate(here)).toEqual(mine)
  expect(errors).toEqual([])
})

test('a held stand shows its stars, pays once, and leads to the next', async ({ page }) => {
  await boot(page, 'e2e-stands-won')
  await clickMenu(page, 'open-stands')
  await page.getByTestId('stand-begin').click()
  await page.evaluate(() => window.dispatchEvent(new Event('pagehide')))
  await page.addInitScript(() => {
    const save = JSON.parse(localStorage.getItem('spirefall-save')!)
    if (save.run?.stand !== 'narrow_road' || save.run.wave > 0) return
    Object.assign(save.run, { wave: 2, wavesCleared: 2, spireHp: 500, spireMaxHp: 500 })
    delete save.recording
    localStorage.setItem('spirefall-save', JSON.stringify(save))
  })
  await page.reload()
  await page.evaluate(() => {
    window.__harness.dispatch({ type: 'start_wave' })
    window.__harness.fastForward(200)
  })
  const result = page.getByTestId('stand-result')
  await expect(result).toContainText('The Narrow Road: held')
  // Undefended, so everything walked in: held and thrifty, not clean.
  await expect(result.getByRole('img', { name: '2 of 3 stars' })).toBeVisible()
  await expect(page.getByTestId('stand-pay')).toContainText('50 Sparks')
  await page.getByTestId('stand-more').click()
  await expect(page.getByTestId('stands-panel')).toContainText('2 of 36 stars found')
  await expect(page.getByTestId('stand-rookery')).toHaveAttribute('aria-pressed', 'true')
})

test('the daily leaves a run waiting too', async ({ page }) => {
  await boot(page, 'e2e-daily-waits')
  await page.evaluate(() => { window.__harness.dispatch({ type: 'start_wave' }); window.__harness.fastForward(1) })
  await clickMenu(page, 'daily-run')
  await expect(page.getByTestId('daily-panel')).toContainText('Your run will wait')
  await page.getByTestId('daily-start').click()
  await expect(page.locator('.head-decree')).toBeVisible()
  await clickMenu(page, 'abandon-run')
  await page.getByTestId('confirm-yes').click()
  await expect(page.getByTestId('next-run')).toContainText('Return to your run')
  await page.getByTestId('next-run').click()
  expect(await page.evaluate(() => window.__harness.getState().seed)).toBe('e2e-daily-waits')
})
