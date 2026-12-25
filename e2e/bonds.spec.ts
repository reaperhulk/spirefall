import { expect, test } from '@playwright/test'
import { boot } from './ui-helpers'

test('a relic that completes a bond says so, and the bond is kept in the plan and the Codex', async ({ page }) => {
  const errors = await boot(page, 'e2e-bond')
  await page.addInitScript(() => {
    const save = JSON.parse(localStorage.getItem('spirefall-save')!)
    if (save.run.relics.length > 0) return
    save.run.relics = ['stoneskin']
    save.run.relicOffer = ['field_medicine', 'keen_sights', 'colossus']
    delete save.recording
    localStorage.setItem('spirefall-save', JSON.stringify(save))
  })
  await page.evaluate(() => window.dispatchEvent(new Event('pagehide')))
  await page.reload()
  await expect(page.getByTestId('completes-bedrock')).toContainText('The first enemy to reach the Spire')
  await expect(page.getByTestId('relic-keen_sights')).toContainText("With Executioner's Seal")
  await page.getByTestId('relic-field_medicine').click()
  await expect(page.getByTestId('relic-modal')).toBeHidden()
  await page.getByTestId('open-plan').click()
  await expect(page.getByTestId('held-bonds')).toContainText('Bedrock')
  await page.keyboard.press('Escape')
  await page.keyboard.press('c')
  await page.getByTestId('codex-tab-relics').click()
  await expect(page.getByTestId('bond-bedrock')).toHaveClass(/formed/)
  await expect(page.getByTestId('bond-midas')).not.toHaveClass(/formed/)
  expect(errors).toEqual([])
})
