import { expect, test } from '@playwright/test'
import { boot } from './ui-helpers'

test('the Rampart is raised by key, stands on the board, and falls', async ({ page }) => {
  const errors = await boot(page, 'e2e-rampart')
  await expect(page.getByTestId('ability-rampart')).toHaveCount(0)
  // Where the horde comes in, so the wall can go up ahead of it.
  const cells = await page.evaluate(() => {
    const h = window.__harness
    const s = h.getState()
    s.abilities = { meteor: 0, frost_nova: 0, rampart: 0 }
    s.spireHp = s.spireMaxHp = 1000
    h.dispatch({ type: 'start_wave' })
    h.fastForward(1)
    const at = h.getState().enemies[0]!.pos
    return { cx: Math.floor(at.x / 1000), cy: Math.floor(at.y / 1000) }
  })
  const board = page.getByTestId('playfield')
  const box = (await board.boundingBox())!
  const cell = box.width / 24
  await page.keyboard.press('a')
  await expect(page.getByTestId('ability-rampart')).toHaveClass(/selected/)
  await board.click({ position: { x: (cells.cx + 3.5) * cell, y: (cells.cy + 0.5) * cell } })
  await expect.poll(() => page.evaluate(() => window.__harness.getState().rampart?.ticks ?? 0)).toBeGreaterThan(0)
  await page.evaluate(() => window.__harness.fastForward(6))
  expect(await page.evaluate(() => window.__harness.getState().rampart)).toBeUndefined()
  expect(errors).toEqual([])
})
