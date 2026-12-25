import { expect, test } from '@playwright/test'
import { boot } from './ui-helpers'

test('a waiting assault is announced under the board and leads to the choice', async ({ page }) => {
  const errors = await boot(page, 'e2e-assault')
  await expect(page.getByTestId('assault-offer')).toHaveCount(0)
  await page.evaluate(() => {
    const h = window.__harness, s = h.getState()
    s.wave = 6
    s.assaultOffer = true
    h.fastForward(1 / 30)
  })
  // One offer at a time: the assault goes before the doctrine, which can wait.
  await expect(page.getByTestId('doctrine-offer')).toHaveCount(0)
  await page.getByTestId('assault-offer').click()
  const assaults = page.getByRole('region', { name: 'Choose the next assault' }).getByRole('button')
  await expect(assaults).toHaveCount(3)
  await expect(assaults.locator('.choice-sigil.assault')).toHaveCount(3)
  await assaults.first().click()
  await expect(page.getByTestId('assault-offer')).toHaveCount(0)
  expect(await page.evaluate(() => window.__harness.getState().assault !== null)).toBe(true)

  await page.getByTestId('doctrine-offer').click()
  await page.getByTestId('doctrine-siege').click()
  await expect(page.getByTestId('doctrine-offer')).toHaveCount(0)
  expect(errors).toEqual([])
})
