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
