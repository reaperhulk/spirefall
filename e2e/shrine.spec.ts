import { expect, test } from '@playwright/test'

test('a shrine is found on the field, accepted there, and says how it went', async ({ page }) => {
  await page.goto('/?seed=e2e-shrine&biome=verdant')
  await page.getByTestId('playfield').waitFor()
  const cell = await page.evaluate(() => {
    const h = window.__harness
    Object.assign(h.getState(), { wave: 4, waveBudget: 100, phase: 'wave', enemies: [], pendingSpawns: [] })
    h.fastForward(0.1)
    return h.getState().shrine!.cell
  })
  await expect(page.getByText('to hear its terms')).toBeVisible()
  const board = (await page.getByTestId('playfield').boundingBox())!
  await page.mouse.click(board.x + ((cell.cx + 0.5) * board.width) / 24, board.y + ((cell.cy + 0.5) * board.height) / 14)
  const plan = page.getByRole('dialog', { name: 'Build and objectives' })
  await expect(plan).toContainText('Losing it costs nothing')
  await expect(plan.getByTestId('accept-shrine')).toBeInViewport()
  await plan.getByTestId('accept-shrine').click()
  await expect.poll(() => page.evaluate(() => window.__harness.getState().shrine!.status)).toBe('active')
  // Nobody stands guard: the wave passes and the shrine goes dark.
  await page.evaluate(() => {
    const h = window.__harness
    Object.assign(h.getState(), { wave: 5, phase: 'wave', enemies: [], pendingSpawns: [] })
    h.fastForward(0.1)
  })
  await expect(page.getByText('The shrine went dark')).toBeVisible()
})
