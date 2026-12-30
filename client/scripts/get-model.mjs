// downloads the speech model for captions into public/, so we host it ourselves.
// npm run model
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { brotliCompressSync, constants } from 'node:zlib'

const VERSION = 'b1e9b6aae3c3c7298f10c3798393fdf38e8fbbad'
const FROM = `https://huggingface.co/onnx-community/moonshine-base-ONNX/resolve/${VERSION}/`
// same folder name as in src/lib/captions.worker.ts
const TO = join(import.meta.dirname, '../public/assets/models/moonshine-base-b1e9b6a')

// sha256 of the big ones
const FILES = {
  'config.json': null,
  'generation_config.json': null,
  'preprocessor_config.json': null,
  'tokenizer.json': null,
  'tokenizer_config.json': null,
  'onnx/encoder_model_quantized.onnx': '1dd9ab0a7f987113d30affcba5a068d11c8f90fa0223caa3e491ade431ad9751',
  'onnx/decoder_model_merged_quantized.onnx': 'cc9f3cd6698a369c6008b41aa60aa3fb3322e7f03c9bdf19d8e6b7200afca4f3',
}

// big files fail sometimes on slow internet, so try a few times
async function download(file, hash) {
  for (let attempt = 1; ; attempt++) {
    try {
      const res = await fetch(FROM + file)
      if (!res.ok) throw new Error(`status ${res.status}`)
      const data = Buffer.from(await res.arrayBuffer())
      if (hash && createHash('sha256').update(data).digest('hex') !== hash)
        throw new Error('wrong checksum')
      return data
    } catch (e) {
      console.warn(`${file}: ${e.message}`)
      if (attempt === 4) throw e
      await new Promise((r) => setTimeout(r, attempt * 2000))
    }
  }
}

for (const [file, hash] of Object.entries(FILES)) {
  const path = join(TO, file)
  if (!existsSync(path)) {
    const data = await download(file, hash)
    mkdirSync(dirname(path), { recursive: true })
    writeFileSync(path, data)
    console.log(file)
  }
  // caddy sends the .br one, it's about 30% smaller
  if (!existsSync(path + '.br')) {
    const params = { [constants.BROTLI_PARAM_QUALITY]: 5 }
    writeFileSync(path + '.br', brotliCompressSync(readFileSync(path), { params }))
  }
}
