import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { expect, it } from 'vitest'
import { RELIC_IDS } from '../../data/content'
import { RelicSigil } from '../RelicSigil'

it('every relic has an engraving of its own', () => {
  const drawn = RELIC_IDS.map((id) => renderToStaticMarkup(createElement(RelicSigil, { id })).match(/class="engraving" d="([^"]+)"/)?.[1])
  expect(drawn.every((d) => d && !/undefined|NaN/.test(d))).toBe(true)
  expect(new Set(drawn).size).toBe(RELIC_IDS.length)
})
