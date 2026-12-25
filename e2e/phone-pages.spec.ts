import { expect, test } from '@playwright/test'
import { boot } from './ui-helpers'

const PAGES = ['daily-run', 'open-stats', 'open-codex', 'open-chronicle', 'open-tree', 'open-settings']

for (const width of [320, 390]) {
  test.describe(`${width}px phone`, () => {
    test.use({ viewport: { width, height: 700 }, hasTouch: true, isMobile: true })

    test('no page of the menu runs off the side', async ({ page }) => {
      const errors = await boot(page, 'e2e-pages')
      for (const id of PAGES) {
        await page.getByRole('button', { name: 'Menu', exact: true }).tap()
        await page.getByTestId(id).tap()
        const dialog = page.locator('[aria-modal="true"]').last()
        await expect(dialog).toBeVisible()
        const tabs = dialog.getByRole('tab').or(dialog.locator('.codex-tab'))
        for (let i = 0; i < Math.max(1, await tabs.count()); i++) {
          if (await tabs.count()) await tabs.nth(i).tap()
          const over = await dialog.evaluate((el) => el.scrollWidth - el.clientWidth)
          expect(over, `${id}, tab ${i}`).toBeLessThanOrEqual(1)
        }
        await page.keyboard.press('Escape')
        await expect(page.locator('[aria-modal="true"]')).toHaveCount(0)
      }
      expect(errors).toEqual([])
    })
  })
}

test('a relic offer with a doctrine to focus on keeps its buttons on a phone screen', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await boot(page, 'e2e-relic-phone')
  await page.addInitScript(() => {
    const save = JSON.parse(localStorage.getItem('spirefall-save')!)
    Object.assign(save.run, { wave: 5, wavesCleared: 5, waveBudget: 60, gold: 4000, doctrine: 'war_economy', relicOffer: ['longsight', 'keen_sights', 'heavy_powder'] })
    delete save.recording
    localStorage.setItem('spirefall-save', JSON.stringify(save))
  })
  await page.evaluate(() => window.dispatchEvent(new Event('pagehide')))
  await page.reload()
  await expect(page.getByTestId('relic-focus')).toBeVisible()
  const over = await page.getByRole('dialog', { name: 'Relic offer' }).evaluate((el) => el.scrollWidth - el.clientWidth)
  expect(over).toBeLessThanOrEqual(0)
})
