const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const test = require('node:test')
const ts = require('typescript')

function loadVoice() {
  const source = fs.readFileSync(path.join(__dirname, '../lib/voice.ts'), 'utf8')
  const code = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText
  const mod = { exports: {} }
  const localRequire = (name) => name === '@/lib/api-config' ? { wsBase: () => 'ws://local' } : require(name)
  new Function('exports', 'require', 'module', code)(mod.exports, localRequire, mod)
  return mod.exports
}

test('captures and buffers microphone audio before the server is ready', async () => {
  let resolvePermission
  let processor
  let socket
  let trackStopped = false
  const track = { stop() { trackStopped = true } }
  const stream = { getTracks: () => [track] }
  const previousNavigator = Object.getOwnPropertyDescriptor(globalThis, 'navigator')
  const previousWindow = globalThis.window
  const previousSocket = globalThis.WebSocket
  Object.defineProperty(globalThis, 'navigator', {
    configurable: true,
    value: { mediaDevices: { getUserMedia: () => new Promise((resolve) => { resolvePermission = resolve }) } },
  })
  class FakeAudioContext {
    constructor() { this.sampleRate = 16000; this.state = 'running'; this.destination = {} }
    async resume() {}
    async close() { this.state = 'closed' }
    createMediaStreamSource() { return { connect() {} } }
    createScriptProcessor() { processor = { connect() {}, disconnect() {}, onaudioprocess: null }; return processor }
  }
  class FakeWebSocket {
    static OPEN = 1
    constructor() { socket = this; this.readyState = 1; this.sent = [] }
    send(value) { this.sent.push(value) }
    close() { this.readyState = 3; this.onclose?.() }
  }
  globalThis.window = { AudioContext: FakeAudioContext }
  globalThis.WebSocket = FakeWebSocket
  try {
    let capturing = false
    const pending = loadVoice().startLiveVoice({
      onCapturing: () => { capturing = true },
      onPartial: () => {}, onFinal: () => {}, onError: () => {},
    })
    assert.ok(socket, 'network connection starts before microphone permission resolves')
    socket.onopen()
    resolvePermission(stream)
    await new Promise((resolve) => setImmediate(resolve))
    assert.equal(capturing, true, 'microphone is active before the remote session starts')
    processor.onaudioprocess({ inputBuffer: { getChannelData: () => new Float32Array([0.25, -0.25]) } })
    assert.equal(socket.sent.length, 1, 'only the configuration is sent before the session starts')
    socket.onmessage({ data: JSON.stringify({ event: 'session.begin' }) })
    const handle = await pending
    assert.deepEqual(Array.from(new Int16Array(socket.sent[1])), [8191, -8192])
    handle.cancel()
    assert.equal(trackStopped, true)
  } finally {
    if (previousNavigator) Object.defineProperty(globalThis, 'navigator', previousNavigator)
    else delete globalThis.navigator
    globalThis.window = previousWindow
    globalThis.WebSocket = previousSocket
  }
})
