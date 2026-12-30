import type { FromWorker } from './captions.worker'
import workletUrl from './captions.worklet.js?url&no-inline'

// live captions: cuts what you say into sentences and turns them into text.
// all of it happens on this device

// % downloaded while loading
export type CaptionStatus = number | 'ready' | 'failed'

const MODEL_RATE = 16000
// quieter than the speaking indicator so soft words aren't lost
const LOUD = 0.01
const PAUSE_SECS = 0.6
// kept from before you got loud, or the first letter goes missing
const LEAD_SECS = 0.3
const MIN_LOUD_SECS = 0.2
const MAX_SECS = 12
// slow phones fall behind, so skip sentences instead of getting later and later
const MAX_WAITING = 2

export class Captions {
  private ctx = new AudioContext()
  private worker = new Worker(new URL('./captions.worker.ts', import.meta.url), { type: 'module' })
  private chunks: Float32Array[] = []
  private loud = 0
  private quiet = 0
  private waiting = 0
  private closed = false
  private ready = false
  private onStatus: (status: CaptionStatus) => void

  constructor(
    stream: MediaStream,
    onText: (text: string) => void,
    onStatus: (status: CaptionStatus) => void,
  ) {
    this.onStatus = onStatus
    onStatus(0)
    this.worker.onerror = () => this.fail()
    this.worker.onmessage = ({ data: msg }: MessageEvent<FromWorker>) => {
      if (this.closed) return
      if (msg.type === 'loading') onStatus(msg.percent)
      else if (msg.type === 'ready') {
        this.ready = true
        onStatus('ready')
      } else if (msg.type === 'failed') this.fail()
      else {
        this.waiting--
        if (msg.text) onText(msg.text)
      }
    }
    this.listen(stream).catch((e) => {
      console.warn('captions failed', e)
      this.fail()
    })
  }

  close() {
    if (this.closed) return
    this.closed = true
    this.worker.terminate()
    void this.ctx.close()
  }

  private fail() {
    if (this.closed) return
    this.close()
    this.onStatus('failed')
  }

  private async listen(stream: MediaStream) {
    await this.ctx.audioWorklet.addModule(workletUrl)
    if (this.closed) return
    const tap = new AudioWorkletNode(this.ctx, 'caption-tap', { numberOfOutputs: 0 })
    tap.port.onmessage = (e: MessageEvent<Float32Array>) => this.hear(e.data)
    this.ctx.createMediaStreamSource(stream).connect(tap)
    void this.ctx.resume()
  }

  private hear(chunk: Float32Array) {
    // or things said during the download show up a minute late
    if (!this.ready) return
    const secs = chunk.length / this.ctx.sampleRate
    let sum = 0
    for (const s of chunk) sum += s * s
    const isLoud = Math.sqrt(sum / chunk.length) > LOUD

    this.chunks.push(chunk)
    if (isLoud) {
      this.loud += secs
      this.quiet = 0
    } else {
      this.quiet += secs
    }

    if (this.loud === 0) {
      while (this.chunks.length * secs > LEAD_SECS) this.chunks.shift()
    } else if (this.quiet >= PAUSE_SECS || this.chunks.length * secs >= MAX_SECS) {
      const sentence = this.chunks
      const isSpeech = this.loud >= MIN_LOUD_SECS // not just a click
      this.chunks = []
      this.loud = 0
      this.quiet = 0
      if (isSpeech) void this.send(sentence)
    }
  }

  private async send(chunks: Float32Array[]) {
    if (this.waiting >= MAX_WAITING) return
    this.waiting++
    const rate = this.ctx.sampleRate
    const length = chunks.reduce((n, c) => n + c.length, 0)
    // the model wants 16 kHz
    const offline = new OfflineAudioContext(1, Math.ceil((length / rate) * MODEL_RATE), MODEL_RATE)
    const buffer = offline.createBuffer(1, length, rate)
    let at = 0
    for (const c of chunks) {
      buffer.copyToChannel(c as Float32Array<ArrayBuffer>, 0, at)
      at += c.length
    }
    const source = offline.createBufferSource()
    source.buffer = buffer
    source.connect(offline.destination)
    source.start()
    const sound = (await offline.startRendering()).getChannelData(0)
    if (!this.closed) this.worker.postMessage(sound, [sound.buffer])
  }
}
