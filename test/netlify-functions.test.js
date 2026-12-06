import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import test from 'node:test'

const feedback = { wrongCause: '混淆恢复指标', grounding: '题目限制数据损失', rewrite: '此处对应 RPO', prompt: 'RTO 约束什么？' }
const plan = {
  task: '比较两种恢复目标', question: '要衡量可接受的数据丢失窗口，选择哪个指标？',
  options: ['RTO', 'RPO', 'MTBF', 'MTTR'], answerIndex: 1, explanation: 'RPO 限制可容忍的数据丢失时间窗口。',
}

test('Netlify functions preserve the public routes and the authenticated JSON API', async t => {
  const originalEnv = process.env
  const token = randomUUID()
  process.env = { TRAINING_ACCESS_TOKEN: token, DEEPSEEK_API_KEY: randomUUID() }
  t.after(() => { process.env = originalEnv })
  const upstream = t.mock.method(globalThis, 'fetch', async (_url, init) => {
    const input = JSON.parse(JSON.parse(init.body).messages[1].content)
    const output = input.rationale ? feedback : plan
    return Response.json({ choices: [{ finish_reason: 'stop', message: { content: JSON.stringify(output) } }] })
  })
  const feedbackFunction = await import('../netlify/functions/feedback.mjs')
  const planFunction = await import('../netlify/functions/plan.mjs')
  const reference = 'RPO 约束数据丢失窗口。'
  const examples = [
    ['feedback', feedbackFunction, { topic: '恢复目标', reference, rationale: '我选了 RTO' }, feedback],
    ['plan', planFunction, { topic: '恢复目标', reference }, plan],
  ]
  for (const [name, entry, input, output] of examples) {
    await t.test(name, async () => {
      assert.equal(entry.config.path, '/api/' + name)
      const url = new URL(entry.config.path, 'https://example.test')
      const invoke = init => entry.default(new Request(url, init), {})
      const post = (body, headers) => invoke({ method: 'POST', headers, body })
      const headers = { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token }
      const previousCalls = upstream.mock.callCount()

      const wrongMethod = await invoke({ method: 'GET' })
      assert.equal(wrongMethod.status, 405)
      assert.equal(wrongMethod.headers.get('Allow'), 'POST')
      const unauthenticated = await post(JSON.stringify(input), { 'Content-Type': 'application/json' })
      assert.equal(unauthenticated.status, 401)
      assert.equal(unauthenticated.headers.get('Cache-Control'), 'no-store')
      assert.deepEqual(Object.keys(await unauthenticated.json()), ['error'])
      assert.equal((await post('{', headers)).status, 400)
      assert.equal((await post(JSON.stringify(input), { ...headers, 'Content-Type': 'text/plain' })).status, 415)
      // No Content-Length header. The UTF-8 request stream exceeds the byte limit.
      assert.equal((await post(JSON.stringify({ ...input, reference: '字'.repeat(12_000) }), headers)).status, 413)
      assert.equal(upstream.mock.callCount(), previousCalls)

      const response = await post(JSON.stringify(input), headers)
      assert.equal(response.status, 200)
      assert.match(response.headers.get('Content-Type'), /^application\/json\b/)
      assert.equal(response.headers.get('Cache-Control'), 'no-store')
      assert.deepEqual(await response.json(), output)
      assert.equal(upstream.mock.callCount(), previousCalls + 1)
    })
  }
})
