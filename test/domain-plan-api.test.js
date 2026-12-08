import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import test from 'node:test'
import { createPlanHandler } from '../server/feedback.js'
import { netlifyHandler } from '../server/netlify.js'
import { domains } from '../src/content.js'

const summary = {
  mode: 'domain-plan', day: '2026-12-08', minutes: 20, focusDomainId: 'continuity',
  domains: domains.map(({ id }) => ({ id, total: 2, wrong: 0, uncertain: 1 })),
}
const advice = {
  recommendedDomainId: 'continuity',
  todayTask: '闭卷写出两个恢复目标，再用一个中断场景检查区分依据。',
  nextFocus: '观察换一个场景后能否说清依据，若仍混淆则继续复习这两个目标。',
}

test('domain planning sends only whitelisted aggregates and preserves the locally scheduled focus', async () => {
  const token = randomUUID()
  const seen = []
  let output = advice
  const handler = netlifyHandler(createPlanHandler({
    env: { TRAINING_ACCESS_TOKEN: token, DEEPSEEK_API_KEY: randomUUID() },
    fetchImpl: async (_url, init) => {
      seen.push(JSON.parse(init.body).messages)
      return Response.json({ choices: [{ finish_reason: 'stop', message: { content: JSON.stringify(output) } }] })
    },
  }))
  const send = (body, access = token) => handler(new Request('https://study.example/api/plan', {
    method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + access },
    body: JSON.stringify(body),
  }))
  assert.equal((await send(summary, 'wrong-token')).status, 401)
  const invalid = [
    { question: 'private text' }, { notes: 'personal notes' }, { day: '2026-02-30' },
    { minutes: -1 }, { focusDomainId: 'unknown' }, { domains: summary.domains.slice(1) },
    { domains: [...summary.domains.slice(1), summary.domains[1]] },
    ...[{ selected: 2 }, { answer: 'private answer' }, { id: [] }, { wrong: 2 }, { total: 2.5 }].map(change =>
      ({ domains: [{ ...summary.domains[0], ...change }, ...summary.domains.slice(1)] })),
  ]
  for (const change of invalid) assert.equal((await send({ ...summary, ...change })).status, 400)
  assert.equal((await send({ ...summary, minutes: 0 })).status, 200)
  assert.equal(seen.length, 0)
  const result = await send(summary)
  assert.equal(result.status, 200)
  assert.equal(result.headers.get('Cache-Control'), 'no-store')
  assert.deepEqual(await result.json(), advice)
  assert.deepEqual(JSON.parse(seen[0][1].content), summary)
  assert.match(seen[0][0].content, /每天的复测优先级/)
  for (output of [{ ...advice, recommendedDomainId: 'networks' }, { ...advice, dueDay: '2026-12-09' }, { ...advice, nextFocus: '' }]) {
    assert.equal((await send(summary)).status, 502)
  }
})
