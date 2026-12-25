import { expect, test } from '@playwright/test'

test('a champion is scouted by name, and felling it readies everything', async ({ page }) => {
  await page.goto('/?seed=e2e-champion-8&biome=verdant')
  await page.getByTestId('playfield').waitFor()
  // Surgery to the build phase before its wave: the UI is what is under test.
  await page.evaluate(() => {
    const s = window.__harness.getState()
    Object.assign(s, { wave: 13, wavesCleared: 13, waveBudget: 700, spireHp: 100_000, spireMaxHp: 100_000, gold: 501 })
  })
  await page.getByTestId('boon-offer').locator('button').first().click() // any accepted command repaints the report
  const chip = page.getByTestId('preview-champion')
  await expect(chip).toContainText('Orrin')
  await expect(page.getByTestId('side-brief')).toContainText('Orrin, the Warded')

  await page.getByTestId('start-wave').click()
  const ready = await page.evaluate(() => {
    const h = window.__harness
    for (let i = 0; i < 600 && !h.getState().enemies.some((e) => e.champion); i++) h.fastForward(0.2)
    const s = h.getState()
    const champion = s.enemies.find((e) => e.champion)!
    s.commandCharges = 0
    for (const id of Object.keys(s.abilities)) s.abilities[id] = 500
    champion.hp = 0
    h.fastForward(0.1)
    const after = h.getState()
    return { charges: after.commandCharges, abilities: Object.values(after.abilities) }
  })
  expect(ready.charges).toBeGreaterThan(0)
  expect(ready.abilities.every((cd) => cd === 0)).toBe(true)
})
