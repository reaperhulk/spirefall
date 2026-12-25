import { expect, test } from '@playwright/test'
import { boot } from './ui-helpers'

test('a tower offers its third path once it is earned, and says how far off it is before', async ({ page }) => {
  const errors = await boot(page, 'e2e-mastery')
  await page.addInitScript(() => {
    const save = JSON.parse(localStorage.getItem('spirefall-save')!)
    if (save.run.masteries) return
    const tower = (id: number, type: string, cx: number) => ({ id, type, tier: 2, spec: null, enhance: 0, cell: { cx, cy: 7 }, cooldown: 0, targeting: 'first', kills: 0, damageDealt: 0, shots: 0 })
    save.run.towers = [tower(901, 'arrow', 12), tower(902, 'cannon', 14)]
    save.run.nextEntityId = 1000
    save.run.masteries = ['cannon']
    save.run.gold = 900
    save.meta.towerWaves = { arrow: 41, cannon: 60 }
    delete save.recording
    localStorage.setItem('spirefall-save', JSON.stringify(save))
  })
  await page.evaluate(() => window.dispatchEvent(new Event('pagehide')))
  await page.reload()
  const box = (await page.getByTestId('playfield').boundingBox())!
  const select = (cx: number) => page.mouse.click(box.x + ((cx + 0.5) * box.width) / 24, box.y + (7.5 * box.height) / 14)
  await select(12)
  await expect(page.getByTestId('mastery-note')).toContainText('41 so far')
  await expect(page.getByTestId('spec-skyhook')).toHaveCount(0)
  await select(14)
  await page.getByTestId('spec-thunderclap').click()
  await expect(page.getByTestId('spec-thunderclap')).toHaveCount(0)
  await expect(page.locator('.tower-card-rank')).toContainText('Thunderclap')
  expect(errors).toEqual([])
})
