type Job = { buffer: ArrayBuffer; width: number; height: number; amount: number; threshold: number; vertical: boolean }

self.onmessage = ({ data }: MessageEvent<Job>) => {
  const { buffer, width, height, amount, threshold, vertical } = data
  const pixels = new Uint8ClampedArray(buffer)
  const lines = vertical ? width : height
  const length = vertical ? height : width
  const stride = vertical ? width * 4 : 4
  const limit = Math.max(2, Math.round(length * amount / 185))
  const floor = threshold * 2.55

  for (let line = 0; line < lines; line++) {
    const start = line * (vertical ? 4 : width * 4)
    const run: { color: number; light: number }[] = []
    const flush = (end: number) => {
      if (run.length > 1) {
        run.sort((a, b) => a.light - b.light)
        const offset = start + (end - run.length) * stride
        run.forEach(({ color }, index) => {
          const pixel = offset + index * stride
          pixels[pixel] = color >>> 24
          pixels[pixel + 1] = (color >>> 16) & 255
          pixels[pixel + 2] = (color >>> 8) & 255
          pixels[pixel + 3] = color & 255
        })
      }
      run.length = 0
    }

    for (let step = 0; step < length; step++) {
      const i = start + step * stride
      const light = pixels[i] * 0.2126 + pixels[i + 1] * 0.7152 + pixels[i + 2] * 0.0722
      if (light < floor || pixels[i + 3] === 0) {
        flush(step)
        continue
      }
      const color = (pixels[i] << 24) | (pixels[i + 1] << 16) | (pixels[i + 2] << 8) | pixels[i + 3]
      run.push({ color, light })
      if (run.length === limit) flush(step + 1)
    }
    flush(length)
  }
  self.postMessage(buffer, { transfer: [buffer] })
}
