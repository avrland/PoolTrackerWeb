import { readFileSync } from 'node:fs'
import { runInNewContext } from 'node:vm'
import { expect, it, vi } from 'vitest'

const script = readFileSync('public/traffic-v1.js', 'utf8')

function load(path, opts = {}) {
  const events = []
  const dialog = { addEventListener: vi.fn() }
  const context = {
    location: new URL(path, 'https://pool.test'),
    crypto, URL, URLSearchParams, navigator: {}, sessionStorage,
    document: { querySelector: () => dialog, addEventListener: vi.fn() },
    performance, addEventListener: vi.fn(),
    fetch: async (url, options) => events.push({url, ...options, body: JSON.parse(options.body)}),
    ...opts,
  }
  context.window = context
  runInNewContext(script, context)
  return { events, traffic: context.poolTraffic }
}

it('links the dashboard and story in one tab without sending raw URLs', () => {
  const dashboard = load('/')
  dashboard.traffic.page('/')
  dashboard.traffic.page('/pool/sport')
  const { events, traffic } = load('/wrapped/2026/?utm_source=banner&private=secret')
  traffic.slide(5)
  traffic.slide(0)
  traffic.slide(0)
  expect(events.map(e => e.body.slides)).toEqual([0, 32, 33, 33])
  expect(events[0].body.visit).toBe(dashboard.events[0].body.visit)
  expect(events[0].body.id).not.toBe(dashboard.events[0].body.id)
  expect(dashboard.events[1].body.page).toBe('sport')
  expect(events[0]).toMatchObject({credentials:'omit', url:'/api/analytics/', body:{source:'banner'}})
  expect(JSON.stringify(events)).not.toContain('secret')
})

it('classifies Facebook links and honors tracking preferences', () => {
  const { events } = load('/wrapped/2026/?utm_source=facebook')
  expect(events[0].body.source).toBe('facebook')
  expect(load('/wrapped/2026/', {navigator:{globalPrivacyControl:true}}).events).toEqual([])
})
