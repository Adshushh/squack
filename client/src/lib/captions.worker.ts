import { env, pipeline } from '@huggingface/transformers'
import mjsUrl from 'onnxruntime-web/ort-wasm-simd-threaded.mjs?url&no-inline'
import wasmUrl from 'onnxruntime-web/ort-wasm-simd-threaded.wasm?url&no-inline'

// runs the speech model away from the page so nothing freezes

export type FromWorker =
  | { type: 'loading'; percent: number }
  | { type: 'ready' }
  | { type: 'text'; text: string }
  | { type: 'failed' }

const SAMPLE_RATE = 16000
const MODEL_BYTES = 63e6

// only use files from our own site
env.allowRemoteModels = false
env.allowLocalModels = true
env.localModelPath = '/assets/models/'
// or it loads the .mjs from a blob: url, which the CSP blocks
env.useWasmCache = false
env.backends.onnx.wasm!.wasmPaths = { mjs: mjsUrl, wasm: wasmUrl }

const reply = (msg: FromWorker) => postMessage(msg)

const loaded = new Map<string, number>()
const model = pipeline('automatic-speech-recognition', 'moonshine-base-b1e9b6a', {
  device: 'wasm',
  dtype: 'q8',
  progress_callback: (p) => {
    if (p.status !== 'progress') return
    loaded.set(p.file, p.loaded)
    const bytes = [...loaded.values()].reduce((a, b) => a + b, 0)
    reply({ type: 'loading', percent: Math.min(99, Math.round((bytes / MODEL_BYTES) * 100)) })
  },
})
model.then(
  () => reply({ type: 'ready' }),
  (e) => {
    console.warn('captions failed', e)
    reply({ type: 'failed' })
  },
)

// one sentence at a time
let last: Promise<void> = Promise.resolve()
onmessage = ({ data }: MessageEvent<Float32Array>) => {
  last = last.then(async () => {
    let text = ''
    try {
      const listen = await model
      // it sometimes repeats itself forever, so limit the length
      const max_new_tokens = Math.ceil((data.length / SAMPLE_RATE) * 7) + 5
      const result = await listen(data, { max_new_tokens })
      text = (Array.isArray(result) ? result[0] : result).text.trim()
    } catch (e) {
      console.warn('caption failed', e)
    }
    reply({ type: 'text', text })
  })
}
