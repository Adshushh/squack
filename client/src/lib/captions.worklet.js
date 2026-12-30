// passes the mic sound to captions.ts in bigger pieces
const SIZE = 2048

registerProcessor(
  'caption-tap',
  class extends AudioWorkletProcessor {
    buffer = new Float32Array(SIZE)
    used = 0

    process([input]) {
      const sound = input[0]
      if (!sound) return true
      this.buffer.set(sound, this.used)
      this.used += sound.length
      if (this.used === SIZE) {
        this.port.postMessage(this.buffer)
        this.buffer = new Float32Array(SIZE)
        this.used = 0
      }
      return true
    }
  },
)
