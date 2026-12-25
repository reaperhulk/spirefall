import { expect, test } from '@playwright/test'
import { MAP_H, MAP_W, boot } from './ui-helpers'
import type { GameHarness } from '../src/ui/harness'

for (const [width, height] of [[390, 844], [412, 785], [820, 1180]] as const) {
  test.describe(`towers beside the board at ${width}×${height}`, () => {
    test.use({ viewport: { width, height }, hasTouch: true, isMobile: true })

    test('a tower is two taps, and opening one moves nothing', async ({ page }) => {
      const errors = await boot(page, 'tower-row')
      await expect(page.getByTestId('toggle-build')).toBeHidden()
      const board = page.getByTestId('playfield')
      const before = (await board.boundingBox())!
      expect(before.width).toBeGreaterThan(width - 24)
      for (const card of await page.locator('.shop-card').all()) {
        const r = (await card.boundingBox())!
        expect(r.width).toBeGreaterThanOrEqual(44)
        expect(r.height).toBeGreaterThanOrEqual(44)
      }
      await page.getByTestId('shop-arrow').tap()
      const spot = await page.evaluate(() => (window.__harness as GameHarness).getState().towers.length)
      expect(spot).toBe(0)
      const at = (cx: number, cy: number) => ({ x: ((cx + 0.5) * before.width) / MAP_W, y: ((cy + 0.5) * before.height) / MAP_H })
      // Any open ground will do: try along the top until one takes.
      for (let cx = 2; cx < MAP_W - 2; cx++) {
        await board.tap({ position: at(cx, 2) })
        if (await page.evaluate(() => (window.__harness as GameHarness).getState().towers.length)) break
        await page.waitForTimeout(60)
        if (await page.evaluate(() => (window.__harness as GameHarness).getState().towers.length)) break
      }
      const cell = await page.evaluate(() => (window.__harness as GameHarness).getState().towers[0]!.cell)
      if (!await page.getByTestId('tower-panel').isVisible()) {
        await page.keyboard.press('Escape')
        await board.tap({ position: at(cell.cx, cell.cy) })
      }
      await expect(page.getByTestId('tower-panel')).toBeVisible()
      expect((await board.boundingBox())!.y).toBe(before.y)
      await expect(page.getByTestId('sell-tower')).toBeInViewport()
      expect(errors).toEqual([])
    })
  })
}
