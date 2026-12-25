import { expect, test } from '@playwright/test'
import type { GameHarness } from '../src/ui/harness'
import { boot, chooseTower, clickCell, findBuildCells } from './ui-helpers'

test('placement reports coverage before committing a tower', async ({page}) => {
  await page.goto('/?seed=coverage-preview')
  await page.getByTestId('playfield').waitFor()
  await page.getByTestId('shop-arrow').click()
  const [far, near] = await page.evaluate(() => {
    const h = window.__harness as GameHarness, map = h.getMapInfo()
    const away = (i: number) => Math.min(...map.path.map(c => Math.hypot(c.cx - i % map.width, c.cy - Math.floor(i / map.width))))
    return [map.buildable.findIndex((yes, i) => yes && away(i) > 5), map.buildable.findIndex((yes, i) => yes && away(i) === 1)]
  })
  const canvas = page.getByTestId('playfield'), box = (await canvas.boundingBox())!
  const point = (cell: number) => page.mouse.move(box.x + (cell % 24 + 0.5) * box.width / 24, box.y + (Math.floor(cell / 24) + 0.5) * box.height / 14)
  await point(far!)
  await expect(page.getByTestId('placement-report')).toContainText('cannot reach the road')
  await point(near!)
  await expect(page.getByTestId('placement-report')).toContainText('route cells')
  expect(await page.evaluate(() => (window.__harness as GameHarness).getState().towers.length)).toBe(0)
  await page.mouse.down(); await page.mouse.up()
  await expect.poll(() => page.evaluate(() => (window.__harness as GameHarness).getState().towers.length)).toBe(1)
})

test('a doctrine guide leads to a paid focused relic choice', async ({page}) => {
  await page.goto('/?seed=focused-relic')
  await page.getByTestId('playfield').waitFor()
  await page.evaluate(() => {
    const h = window.__harness as GameHarness, s = h.getState()
    s.wave = 5; s.gold = 1000; s.doctrine = 'storm'
    s.relicOffer = ['keen_sights', 'field_medicine', 'deep_pockets']
    h.fastForward(1 / 30)
  })
  await page.getByTestId('relic-focus').click()
  await expect(page.getByTestId('relic-focus')).toBeDisabled()
  const offer = await page.evaluate(() => (window.__harness as GameHarness).getState().relicOffer)
  expect(offer!.some(r => ['storm_coils','echo_chamber','overcharge','prism_lens'].includes(r))).toBe(true)
  expect(await page.evaluate(() => (window.__harness as GameHarness).getState().gold)).toBeLessThan(1000)
  await page.locator('.relic-card').first().click()
  await page.getByTestId('open-plan').click()
  await page.getByText('Build guide', {exact:true}).click()
  await expect(page.locator('.doctrine-summary')).toContainText('Shield')
})

test('guardian spoils exchange a carried relic instead of adding one', async ({page}) => {
  await page.goto('/?seed=guardian-spoils')
  await page.getByTestId('playfield').waitFor()
  await page.evaluate(() => {
    const h = window.__harness as GameHarness, s = h.getState()
    s.wave = 6; s.relics = ['keen_sights', 'overclock']
    s.relicOffer = ['field_medicine', 'deep_pockets']; s.relicSpoils = true
    h.fastForward(1 / 30)
  })
  await expect(page.getByRole('dialog', { name: "Guardian's spoils" })).toBeVisible()
  await expect(page.getByTestId('relic-reroll')).toHaveCount(0)
  await page.getByTestId('spoils-give-up').selectOption('overclock')
  await page.getByTestId('relic-field_medicine').click()
  await page.evaluate(() => (window.__harness as GameHarness).fastForward(1 / 30))
  await expect(page.getByTestId('relic-modal')).toHaveCount(0)
  const relics = await page.evaluate(() => (window.__harness as GameHarness).getState().relics)
  expect([...relics].sort()).toEqual(['field_medicine', 'keen_sights'])
})

test('the battle brief describes the armed tower, then the readiness for the next wave', async ({ page }) => {
  const errors = await boot(page, 'e2e-brief')
  const brief = page.getByTestId('side-brief')
  await expect(brief).toContainText('Wave 1')
  await page.keyboard.press('2')
  await expect(brief).toContainText('Cannon')
  await expect(brief).toContainText('cannot hit fliers')
  await page.keyboard.press('Escape')
  await page.getByTestId('shop-tesla').hover({ force: true }) // locked towers still explain themselves
  await expect(brief).toContainText('Chains to')
  expect(errors).toEqual([])
})

test('the send button calls the next wave once the gate is empty', async ({ page }) => {
  await boot(page, 'e2e-early')
  await page.addInitScript(() => {
    const save = JSON.parse(localStorage.getItem('spirefall-save')!)
    if (save.run.wave > 0) return
    Object.assign(save.run, { wave: 2, wavesCleared: 2, waveBudget: 60, spireHp: 400, spireMaxHp: 400 })
    delete save.recording
    localStorage.setItem('spirefall-save', JSON.stringify(save))
  })
  await page.evaluate(() => window.dispatchEvent(new Event('pagehide')))
  await page.reload()
  const button = page.getByTestId('start-wave')
  await button.click()
  await expect(button).toBeDisabled()
  await page.evaluate(() => {
    const h = window.__harness
    h.setSpeed(0)
    for (let i = 0; i < 400 && (h.getState().pendingSpawns.length > 0 || h.getState().enemies.length === 0); i++) h.fastForward(0.1)
  })
  await expect(button).toHaveText(/Call wave 4/)
  await button.click()
  await expect(page.getByTestId('wave-label')).toContainText('Wave 4/24')
  await expect(page.getByTestId('board-notice')).toContainText('called early')
})

test('a rock is cleared for gold, and a tower stands where it was', async ({page}) => {
  await page.goto('/?seed=clearing')
  await page.getByTestId('playfield').waitFor()
  const cell = await page.evaluate(() => {
    const h = window.__harness as GameHarness, map = h.getMapInfo()
    return map.buildable.findIndex((yes, i) => !yes && i % map.width > 6 && i % map.width < 16 && !map.path.some(c => c.cy * map.width + c.cx === i))
  })
  const box = (await page.getByTestId('playfield').boundingBox())!
  const at = [box.x + (cell % 24 + 0.5) * box.width / 24, box.y + (Math.floor(cell / 24) + 0.5) * box.height / 14] as const
  await page.mouse.click(...at)
  await expect(page.getByTestId('clear-rock')).toContainText('road')
  await page.getByTestId('clear-rock-confirm').click()
  await expect(page.getByTestId('clear-rock')).toHaveCount(0)
  await expect.poll(() => page.evaluate(() => (window.__harness as GameHarness).getState().cleared)).toEqual([cell])
  await page.getByTestId('shop-arrow').click()
  await page.mouse.click(...at)
  await expect.poll(() => page.evaluate(() => (window.__harness as GameHarness).getState().towers.length)).toBe(1)
})

test('a rematch offers the last layout, in the order it was built', async ({page}) => {
  await page.goto('/?seed=blueprint')
  await page.getByTestId('playfield').waitFor()
  const built = await page.evaluate(() => {
    const h = window.__harness as GameHarness
    h.getState().gold = 600
    for (const c of h.getMapInfo().path) for (const d of [-1, 1]) {
      const n = h.getState().towers.length
      if (n < 5) h.dispatch({ type: 'place_tower', tower: n % 2 ? 'cannon' : 'arrow', cell: { cx: c.cx, cy: c.cy + d } })
      h.fastForward(1 / 30)
    }
    const towers = h.getState().towers.map(t => `${t.type}@${t.cell.cx},${t.cell.cy}`)
    h.dispatch({ type: 'abandon_run' })
    h.fastForward(1 / 30)
    return towers
  })
  expect(built).toHaveLength(5)
  await page.getByRole('button', { name: /Rematch/ }).click()
  // 200 gold: an Arrow, a Cannon and another Arrow, and the rest still waits.
  await page.getByTestId('build-plan').click()
  const now = () => page.evaluate(() => (window.__harness as GameHarness).getState().towers.map(t => `${t.type}@${t.cell.cx},${t.cell.cy}`))
  await expect.poll(now).toEqual(built.slice(0, 3))
  await expect(page.getByTestId('build-plan')).toBeDisabled()
  await page.getByTestId('drop-plan').click()
  await expect(page.getByTestId('build-plan')).toHaveCount(0)
})

test('a tower can be carried to another cell between waves', async ({ page }) => {
  const errors = await boot(page, 'e2e-move')
  const [from, to] = await findBuildCells(page, 2)
  await chooseTower(page, 'shop-arrow')
  await clickCell(page, from![0], from![1])
  await page.evaluate(() => window.__harness.fastForward(0.2))
  await page.keyboard.press('Escape')
  await clickCell(page, from![0], from![1])
  await expect(page.getByTestId('move-tower')).toContainText('free') // it has not fired yet
  await page.getByTestId('move-tower').click()
  // Clicking it again puts it back in place; carrying on takes it along.
  await clickCell(page, from![0], from![1])
  await page.getByTestId('move-tower').click()
  await clickCell(page, to![0], to![1])
  await expect.poll(() => page.evaluate(() => window.__harness.getState().towers.map((t) => [t.cell.cx, t.cell.cy]))).toEqual([to])
  expect(errors).toEqual([])
})

test('a tower with a name is only sold when asked twice', async ({ page }) => {
  const errors = await boot(page, 'e2e-sell-twice')
  const [at] = await findBuildCells(page, 1)
  await chooseTower(page, 'shop-arrow')
  await clickCell(page, at![0], at![1])
  await page.evaluate(() => {
    window.__harness.fastForward(0.2)
    window.__harness.getState().towers[0]!.kills = 5_000
  })
  const standing = () => page.evaluate(() => window.__harness.getState().towers.length)
  await page.keyboard.press('Escape')
  await clickCell(page, at![0], at![1])
  await page.getByTestId('sell-tower').click()
  await expect(page.getByTestId('sell-tower')).toContainText('Sell it?')
  await page.evaluate(() => window.__harness.fastForward(0.2))
  expect(await standing()).toBe(1)
  await page.keyboard.press('x')
  await expect.poll(standing).toBe(0)
  expect(errors).toEqual([])
})

test('holding Enhance keeps enhancing, and one click is still one', async ({ page }) => {
  const errors = await boot(page, 'e2e-hold')
  const [at] = await findBuildCells(page, 1)
  await chooseTower(page, 'shop-arrow')
  await clickCell(page, at![0], at![1])
  await page.evaluate(() => {
    window.__harness.fastForward(0.2)
    const s = window.__harness.getState()
    s.gold = 50_000
    s.towers[0]!.tier = 3
  })
  await page.keyboard.press('Escape')
  await clickCell(page, at![0], at![1])
  const level = () => page.evaluate(() => window.__harness.getState().towers[0]!.enhance)
  await page.getByTestId('upgrade-tower').click()
  await expect.poll(level).toBe(1)
  await expect(page.getByTestId('tower-panel')).toContainText('+1')
  await page.getByTestId('upgrade-tower').hover()
  await page.mouse.down()
  await expect.poll(level).toBeGreaterThan(3)
  await page.mouse.up()
  await page.waitForTimeout(150) // whatever was already ordered lands
  const after = await level()
  await page.waitForTimeout(300)
  expect(await level()).toBe(after)
  expect(errors).toEqual([])
})
