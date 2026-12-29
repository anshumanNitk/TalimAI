const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const test = require('node:test')
const ts = require('typescript')

const source = fs.readFileSync(path.join(__dirname, '../lib/plan-flow.ts'), 'utf8')
const code = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText
const mod = { exports: {} }
new Function('exports', 'require', 'module', code)(mod.exports, require, mod)
const { isGeneratedCurriculum, retryOnce } = mod.exports

test('uses the generated curriculum only when its id and module count match', () => {
  const view = { curriculum: { id: 'new-plan' }, modules: [{ id: 'm1' }, { id: 'm2' }] }
  assert.equal(isGeneratedCurriculum(view, 'new-plan', 2), true)
  assert.equal(isGeneratedCurriculum(view, 'old-plan', 2), false)
  assert.equal(isGeneratedCurriculum(view, 'new-plan', 1), false)
  assert.equal(isGeneratedCurriculum(undefined, 'new-plan', 2), false)
  assert.equal(isGeneratedCurriculum({ curriculum: { id: 'new-plan' }, modules: [] }, 'new-plan', 0), false)
})

test('transient plan or view failure is retried automatically', async () => {
  let calls = 0
  const result = await retryOnce(async () => {
    calls++
    if (calls === 1) throw new Error('temporary failure')
    return { curriculum_id: 'new-plan', modules: 2, gyms: 1 }
  }, async () => {})
  assert.equal(calls, 2)
  assert.equal(result.curriculum_id, 'new-plan')
})

test('persistent failure is surfaced after one retry', async () => {
  let calls = 0
  await assert.rejects(retryOnce(async () => { calls++; throw new Error('unavailable') }, async () => {}), /unavailable/)
  assert.equal(calls, 2)
})
