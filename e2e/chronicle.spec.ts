import { expect, test } from '@playwright/test'
import { boot } from './ui-helpers'

test('the Chronicle opens from the menu and from the keyboard, and keeps the record', async ({ page }) => {
  const errors = await boot(page, 'e2e-chronicle')
  await page.evaluate(() => {
    const h = window.__harness
    h.dispatch({ type: 'start_wave' })
    h.fastForward(3)
    h.dispatch({ type: 'abandon_run' })
    h.fastForward(0.1)
  })
  await page.getByTestId('next-run').first().click()
  await page.keyboard.press('Escape')
  await page.getByTestId('open-chronicle').click()
  const chronicle = page.getByTestId('chronicle')
  await expect(chronicle.getByTestId('records')).toContainText('Runs1')
  await expect(chronicle.getByTestId('map-records').getByRole('listitem')).toHaveCount(7)
  await expect(chronicle.getByTestId('history-spark').getByRole('listitem')).toHaveCount(1)
  await expect(chronicle.getByTestId('achievements')).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(chronicle).toHaveCount(0)
  await page.keyboard.press('h')
  await expect(chronicle).toBeVisible()
  await page.getByTestId('chronicle-close').click()
  await expect(chronicle).toHaveCount(0)
  expect(errors).toEqual([])
})

test('a tower that earns a name is announced, named on its card, and kept in the Chronicle', async ({ page }) => {
  const errors = await boot(page, 'e2e-named')
  const box = (await page.getByTestId('playfield').boundingBox())!
  // An Arrow set down beside the first walker makes a kill; the next one after
  // its count is brought to 149 is the one that names it.
  const cell = await page.evaluate(() => {
    const h = window.__harness
    h.dispatch({ type: 'start_wave' })
    h.fastForward(2)
    const { x, y } = h.getState().enemies[0]!.pos
    const [cx, cy] = [Math.floor(x / 1000), Math.floor(y / 1000)]
    for (const [dx, dy] of [[1, 1], [1, -1], [2, 1], [2, -1], [3, 1], [3, -1]] as const) {
      if (h.getState().towers.length > 0) break
      h.dispatch({ type: 'place_tower', tower: 'arrow', cell: { cx: cx + dx, cy: cy + dy } })
      h.fastForward(1 / 30)
    }
    for (let i = 0; i < 100 && h.getState().kills === 0; i++) h.fastForward(0.1)
    h.getState().towers[0]!.kills = 149
    for (let i = 0; i < 100 && h.getState().towers[0]!.kills === 149; i++) h.fastForward(0.1)
    return h.getState().towers[0]!.cell
  })
  await expect(page.locator('.board-notice')).toContainText('has earned a name')
  await page.mouse.click(box.x + ((cell.cx + 0.5) * box.width) / 24, box.y + ((cell.cy + 0.5) * box.height) / 14)
  const title = page.getByTestId('tower-panel').getByRole('heading')
  await expect(title).not.toHaveText('Arrow')
  const name = (await title.textContent())!
  await page.evaluate(() => {
    window.__harness.dispatch({ type: 'abandon_run' })
    window.__harness.fastForward(0.1)
  })
  await expect(page.getByTestId('finest-tower')).toContainText(name)
  await page.getByTestId('next-run').first().click()
  await page.keyboard.press('h')
  await expect(page.getByTestId('chronicle').getByTestId('finest-tower')).toContainText(name)
  expect(errors).toEqual([])
})

test('a banner is locked until its achievement is earned, then flies and stays up', async ({ page }) => {
  const errors = await boot(page, 'e2e-banner')
  await page.keyboard.press('h')
  await expect(page.getByTestId('banner-watch')).toHaveAttribute('aria-pressed', 'true')
  await expect(page.getByTestId('banner-cycle')).toBeDisabled()
  await expect(page.getByTestId('banner-cycle')).toContainText('Win a run')
  await page.keyboard.press('Escape')
  await page.evaluate(() => {
    window.__harness.dispatch({ type: 'abandon_run' })
    window.__harness.fastForward(0.1)
  })
  await page.addInitScript(() => {
    const save = JSON.parse(localStorage.getItem('spirefall-save')!)
    save.meta.achievements = ['first_victory']
    localStorage.setItem('spirefall-save', JSON.stringify(save))
  })
  await page.reload()
  await page.getByTestId('playfield').waitFor()
  await page.keyboard.press('h')
  await page.getByTestId('banner-cycle').click()
  await expect(page.getByTestId('banner-cycle')).toHaveAttribute('aria-pressed', 'true')
  await page.reload()
  await page.getByTestId('playfield').waitFor()
  await page.keyboard.press('h')
  await expect(page.getByTestId('banner-cycle')).toHaveAttribute('aria-pressed', 'true')
  expect(errors).toEqual([])
})
