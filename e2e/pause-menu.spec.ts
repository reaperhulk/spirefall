import { expect, test } from '@playwright/test'

test('Escape puts things down first, then opens and closes the menu', async ({ page }) => {
  await page.goto('/?seed=escape-menu')
  await page.getByTestId('playfield').waitFor()
  const menu = page.getByRole('dialog', { name: 'Run menu' })
  await page.keyboard.press('1')
  await expect(page.locator('.board.placing')).toHaveCount(1)
  await page.keyboard.press('Escape')
  await expect(page.locator('.board.placing')).toHaveCount(0)
  await expect(menu).toHaveCount(0)
  await page.keyboard.press('Escape')
  await expect(menu).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(menu).toHaveCount(0)
})
