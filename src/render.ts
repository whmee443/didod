import { CanvasTexture, Mesh, OrthographicCamera, PlaneGeometry, Scene, ShaderMaterial, Vector2, Vector3, WebGLRenderer } from 'three'
import { brailleCharacter } from './braille'
import { type Effect, type Project, standardGlyphs, defaultImageSettings } from './model'

function surface(width: number, height: number) {
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const context = canvas.getContext('2d', { willReadFrequently: true })
  if (!context) throw new Error('Canvas 2D is unavailable.')
  return { canvas, context }
}

function loadImage(source: string) {
  return new Promise<HTMLImageElement>((resolve, reject) => {
    const image = new Image()
    image.onload = () => resolve(image)
    image.onerror = () => reject(new Error('This image could not be decoded.'))
    image.src = source
  })
}

export function loadVideoFrame(source: string, time: number, signal?: AbortSignal): Promise<HTMLVideoElement> {
  return new Promise((resolve, reject) => {
    const video = document.createElement('video')
    video.preload = 'auto'
    video.muted = true
    let done = false
    const cleanup = () => {
      signal?.removeEventListener('abort', abort)
      video.onerror = null
      video.onloadeddata = null
      video.onseeked = null
    }
    const fail = (error: unknown) => {
      if (done) return
      done = true
      cleanup()
      video.removeAttribute('src')
      video.load()
      reject(error)
    }
    const finish = () => {
      if (done) return
      done = true
      cleanup()
      resolve(video)
    }
    const abort = () => fail(signal?.reason)
    if (signal?.aborted) { abort(); return }
    signal?.addEventListener('abort', abort, { once: true })
    video.onerror = () => fail(new Error('This video could not be decoded.'))
    video.onloadeddata = () => {
      if (!Number.isFinite(video.duration) || video.duration <= 0) { fail(new Error('Video duration is unavailable.')); return }
      const target = Math.min(Math.max(0, time), Math.max(0, video.duration - .001))
      if (target === 0) finish()
      else {
        video.onseeked = finish
        video.currentTime = target
      }
    }
    video.src = source
  })
}

const fragmentShader = `
uniform sampler2D image;
uniform vec2 size;
uniform vec3 tint;
uniform float amount;
uniform float detail;
uniform int effect;
varying vec2 point;

float light(vec3 c) { return dot(c, vec3(.2126, .7152, .0722)); }
float noise(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
vec4 sampleImage(vec2 p) { return texture2D(image, clamp(p, 0.0, 1.0)); }

void main() {
  vec2 p = point;
  vec4 original = sampleImage(p);
  vec3 c = original.rgb;
  if (effect == 0) {
    float a = detail * 6.2831853;
    vec2 shift = vec2(cos(a), sin(a)) * amount * .055;
    c = vec3(sampleImage(p + shift).r, c.g, sampleImage(p - shift).b);
  } else if (effect == 1) {
    float cell = 2.0 + amount * 24.0;
    vec2 index = floor(p * size / cell);
    vec2 samplePoint = (index + .5) * cell / size;
    vec2 grid = mod(index, 4.0);
    float threshold = (mod(grid.x + grid.y * 2.0, 4.0) * 4.0 + mod(grid.y + grid.x * 2.0, 4.0)) / 16.0;
    float levels = 1.0 + floor(detail * 6.0);
    float ink = clamp(floor(light(sampleImage(samplePoint).rgb) * levels + threshold) / levels, 0.0, 1.0);
    c = mix(vec3(.021, .023, .026), tint, ink);
  } else if (effect == 2) {
    float line = .5 + .5 * sin(p.y * size.y * 1.65);
    float edge = smoothstep(.3, .72, length(p - .5));
    c *= (1.0 - amount * line * .62) * (1.0 - detail * edge * .92);
  } else if (effect == 4) {
    float cell = 3.0 + amount * 38.0;
    vec2 index = floor(p * size / cell);
    vec2 center = (index + .5) * cell / size;
    float luminance = light(sampleImage(center).rgb);
    float radius = sqrt(clamp((luminance - .5) * (1.0 + detail * 2.0) + .5, 0.0, 1.0)) * .7;
    float dotShape = 1.0 - smoothstep(radius - .04, radius + .04, length(fract(p * size / cell) - .5));
    c = mix(vec3(.021, .023, .026), tint, dotShape);
  } else if (effect == 5) {
    float cell = 1.0 + floor(amount * 55.0);
    vec2 offset = vec2(detail * cell * .5, 0.0);
    c = sampleImage(((floor((p * size + offset) / cell) + .5) * cell - offset) / size).rgb;
  } else if (effect == 6) {
    float levels = 2.0 + floor((1.0 - amount) * 14.0);
    c = mix(c, floor(c * (levels - 1.0) + .5) / (levels - 1.0), detail);
  } else if (effect == 7) {
    float row = floor(p.y * 40.0);
    float jump = (noise(vec2(row, 2.0)) - .5) * amount * .08;
    c = sampleImage(p + vec2(jump, 0.0)).rgb;
    float grain = (noise(floor(p * size)) - .5) * detail * .32;
    c = clamp(c * (1.0 - .18 * mod(floor(p.y * size.y), 2.0)) + grain, 0.0, 1.0);
  } else {
    vec2 block = vec2(.08 + detail * .17, .013 + detail * .09);
    vec2 cell = floor(p / block);
    float rand = noise(cell);
    vec2 offset = vec2(rand - .5, noise(cell + 17.0) - .5);
    float blockMask = step(.48, rand);
    c = sampleImage(p + offset * amount * .52 * blockMask).rgb;
  }
  gl_FragColor = vec4(c, original.a);
}
`

class GpuPass {
  renderer = new WebGLRenderer({ alpha: true, antialias: false, premultipliedAlpha: false })
  scene = new Scene()
  camera = new OrthographicCamera(-1, 1, 1, -1, 0, 1)
  shaderFailed = false
  material = new ShaderMaterial({
    uniforms: { image: { value: null }, size: { value: new Vector2() }, tint: { value: new Vector3() }, amount: { value: 0 }, detail: { value: 0 }, effect: { value: 0 } },
    vertexShader: 'varying vec2 point; void main() { point = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
    fragmentShader,
  })

  constructor() {
    this.scene.add(new Mesh(new PlaneGeometry(2, 2), this.material))
    this.renderer.debug.onShaderError = () => { this.shaderFailed = true }
  }

  draw(canvas: HTMLCanvasElement, context: CanvasRenderingContext2D, effect: Effect) {
    if (this.renderer.getContext().isContextLost()) throw new Error('The WebGL context is temporarily unavailable.')
    const texture = new CanvasTexture(canvas)
    const uniforms = this.material.uniforms
    uniforms.image.value = texture
    uniforms.size.value.set(canvas.width, canvas.height)
    const tint = parseInt(effect.color.slice(1), 16)
    uniforms.tint.value.set((tint >> 16) / 255, ((tint >> 8) & 255) / 255, (tint & 255) / 255)
    uniforms.amount.value = effect.amount / 100
    uniforms.detail.value = effect.secondary / 100
    uniforms.effect.value = ['rgb', 'dither', 'crt', 'mosh', 'halftone', 'pixelate', 'palette', 'vhs'].indexOf(effect.type)
    this.renderer.setSize(canvas.width, canvas.height, false)
    try {
      this.renderer.render(this.scene, this.camera)
      if (this.shaderFailed) throw new Error('The WebGL effect could not compile on this device.')
      context.clearRect(0, 0, canvas.width, canvas.height)
      context.drawImage(this.renderer.domElement, 0, 0)
    } finally {
      texture.dispose()
      uniforms.image.value = null
    }
  }
}

function ascii(context: CanvasRenderingContext2D, effect: Effect) {
  const { width, height } = context.canvas
  const columns = Math.max(12, Math.round(42 + effect.amount * 1.57))
  const rows = Math.max(1, Math.round((height / width) * columns * (effect.cellAspect ?? 59) / 100))
  const cellW = width / columns
  const cellH = height / rows
  const mini = surface(columns, rows).context
  mini.drawImage(context.canvas, 0, 0, columns, rows)
  const { data } = mini.getImageData(0, 0, columns, rows)
  const glyphs = Array.from(new Intl.Segmenter().segment(effect.glyphs || standardGlyphs), part => part.segment)
  context.fillStyle = effect.background ?? '#070e10'
  context.fillRect(0, 0, width, height)
  context.font = `700 ${cellH * .91}px monospace`
  context.textBaseline = 'middle'
  context.textAlign = 'center'
  const text: string[] = []

  for (let y = 0; y < rows; y++) {
    let line = ''
    for (let x = 0; x < columns; x++) {
      const i = (y * columns + x) * 4
      const light = (data[i] * .2126 + data[i + 1] * .7152 + data[i + 2] * .0722) * data[i + 3] / 65025
      const value = Math.min(1, Math.max(0, Math.pow(light, 1.35 - effect.secondary * .0105) + (effect.secondary - 50) * (light - .5) * .004))
      const glyph = glyphs[Math.round(value * (glyphs.length - 1))]
      line += glyph
      if (!glyph.trim()) continue
      context.fillStyle = effect.mode === 'Source color' ? `rgb(${data[i]},${data[i + 1]},${data[i + 2]})` : effect.color
      context.globalAlpha = .24 + value * .76
      context.fillText(glyph, (x + .5) * cellW, (y + .52) * cellH, cellW)
    }
    text.push(line)
  }
  context.globalAlpha = 1
  return text.join('\n')
}

function braille(context: CanvasRenderingContext2D, effect: Effect) {
  const { width, height } = context.canvas
  const columns = Math.max(12, Math.round(42 + effect.amount * 1.57))
  const rows = Math.max(1, Math.round((height / width) * columns * (effect.cellAspect ?? 59) / 100))
  const mini = surface(columns * 2, rows * 4).context
  mini.drawImage(context.canvas, 0, 0, mini.canvas.width, mini.canvas.height)
  const pixels = mini.getImageData(0, 0, mini.canvas.width, mini.canvas.height).data
  context.fillStyle = effect.background ?? '#070e10'
  context.fillRect(0, 0, width, height)
  const cellW = width / columns
  const cellH = height / rows
  context.fillStyle = effect.color
  const lines: string[] = []
  for (let y = 0; y < rows; y++) {
    let line = ''
    for (let x = 0; x < columns; x++) {
      const dots: boolean[] = []
      for (let dy = 0; dy < 4; dy++) {
        for (let dx = 0; dx < 2; dx++) {
          const index = ((y * 4 + dy) * columns * 2 + x * 2 + dx) * 4
          const light = (pixels[index] * .2126 + pixels[index + 1] * .7152 + pixels[index + 2] * .0722) * pixels[index + 3] / 255
          const active = light > effect.secondary * 2.55
          dots.push(active)
          if (active) {
            context.beginPath()
            context.arc((x + (dx + .5) / 2) * cellW, (y + (dy + .5) / 4) * cellH, Math.min(cellW / 5, cellH / 9), 0, Math.PI * 2)
            context.fill()
          }
        }
      }
      line += brailleCharacter(dots)
    }
    lines.push(line)
  }
  return lines.join('\n')
}

function sort(context: CanvasRenderingContext2D, effect: Effect, signal: AbortSignal) {
  if (!effect.amount) return Promise.resolve()
  const { width, height } = context.canvas
  const { data } = context.getImageData(0, 0, width, height)
  return new Promise<void>((resolve, reject) => {
    const worker = new Worker(new URL('./sort.worker.ts', import.meta.url), { type: 'module' })
    const close = () => {
      worker.terminate()
      signal.removeEventListener('abort', abort)
    }
    const abort = () => { close(); reject(signal.reason) }
    signal.addEventListener('abort', abort, { once: true })
    worker.onmessage = ({ data: buffer }) => {
      close()
      context.putImageData(new ImageData(new Uint8ClampedArray(buffer), width, height), 0, 0)
      resolve()
    }
    worker.onerror = () => { close(); reject(new Error('Pixel Sort failed.')) }
    worker.postMessage({ buffer: data.buffer, width, height, amount: effect.amount, threshold: effect.secondary, vertical: effect.mode === 'Vertical' }, [data.buffer])
  })
}

let gpu: GpuPass | undefined
let imageCache: { source: string; image: Promise<HTMLImageElement> } | undefined

function displace(context: CanvasRenderingContext2D, map: HTMLCanvasElement, shiftX: number, shiftY: number) {
  const { width, height } = context.canvas
  const mapContext = map.getContext('2d')!
  const mapPixels = mapContext.getImageData(0, 0, width, height).data
  const source = context.getImageData(0, 0, width, height).data
  const output = context.createImageData(width, height)
  const distanceX = width * shiftX / 100
  const distanceY = height * shiftY / 100
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const offset = (y * width + x) * 4
      const luminance = mapPixels[offset] * .2126 + mapPixels[offset + 1] * .7152 + mapPixels[offset + 2] * .0722
      const displacement = ((luminance - 128) / 128) * (mapPixels[offset + 3] / 255)
      const fromX = Math.max(0, Math.min(width - 1, Math.round(x - distanceX * displacement)))
      const fromY = Math.max(0, Math.min(height - 1, Math.round(y - distanceY * displacement)))
      const sample = (fromY * width + fromX) * 4
      for (let channel = 0; channel < 4; channel++) output.data[offset + channel] = source[sample + channel]
    }
  }
  context.putImageData(output, 0, 0)
}

export async function renderProject(project: Project, signal: AbortSignal, maxSide = 1600, allowUpscale = false, time = 0) {
  const isVideo = project.source.startsWith('data:video/')
  if (!isVideo && imageCache?.source !== project.source) imageCache = { source: project.source, image: loadImage(project.source) }
  const media = isVideo ? await loadVideoFrame(project.source, time, signal) : await imageCache!.image
  signal.throwIfAborted()
  const naturalWidth = media instanceof HTMLVideoElement ? media.videoWidth : media.naturalWidth
  const naturalHeight = media instanceof HTMLVideoElement ? media.videoHeight : media.naturalHeight
  const settings = project.imageSettings ?? defaultImageSettings
  const sourceWidth = naturalWidth * (1 - (settings.cropLeft + settings.cropRight) / 100)
  const sourceHeight = naturalHeight * (1 - (settings.cropTop + settings.cropBottom) / 100)
  const requestedScale = maxSide / Math.max(sourceWidth, sourceHeight)
  const fraction = allowUpscale ? requestedScale : Math.min(1, requestedScale)
  const width = Math.max(1, Math.round(sourceWidth * fraction))
  const height = Math.max(1, Math.round(sourceHeight * fraction))
  const texts = new Map<string, string>()
  const source = surface(width, height)
  source.context.drawImage(media, naturalWidth * settings.cropLeft / 100, naturalHeight * settings.cropTop / 100, sourceWidth, sourceHeight, 0, 0, width, height)
  if (media instanceof HTMLVideoElement) { media.removeAttribute('src'); media.load() }
  if (settings.brightness !== 100 || settings.contrast !== 100) {
    const pixels = source.context.getImageData(0, 0, width, height)
    const brightness = settings.brightness / 100
    const contrast = settings.contrast / 100
    for (let index = 0; index < pixels.data.length; index += 4) {
      for (let channel = 0; channel < 3; channel++) {
        const bright = Math.min(255, pixels.data[index + channel] * brightness)
        pixels.data[index + channel] = (bright - 127.5) * contrast + 127.5
      }
    }
    source.context.putImageData(pixels, 0, 0)
  }
  async function apply(context: CanvasRenderingContext2D, effect: Effect) {
    if (!effect.enabled) return
    if (effect.type === 'sort') await sort(context, effect, signal)
    else if (effect.type === 'ascii') texts.set(effect.id, ascii(context, effect))
    else if (effect.type === 'braille') texts.set(effect.id, braille(context, effect))
    else { gpu ??= new GpuPass(); gpu.draw(context.canvas, context, effect) }
  }
  if (!project.graph) {
    for (const effect of project.effects) {
      signal.throwIfAborted()
      await apply(source.context, effect)
    }
    return { canvas: source.canvas, texts }
  }
  const graph = project.graph
  const cache = new Map<string, Promise<HTMLCanvasElement>>()
  function evaluate(id: string): Promise<HTMLCanvasElement> {
    const existing = cache.get(id)
    if (existing) return existing
    const task = (async () => {
      signal.throwIfAborted()
      const node = graph!.nodes.find(item => item.id === id)!
      if (node.kind === 'source') return source.canvas
      const input = async (name: string) => {
        const edge = graph!.edges.find(item => item.target === id && item.input === name)
        return edge ? evaluate(edge.source) : undefined
      }
      const target = surface(width, height)
      if (node.kind === 'gradient') {
        const gradient = target.context.createLinearGradient(0, 0, width, height)
        gradient.addColorStop(0, node.color2 ?? '#101720')
        gradient.addColorStop(1, node.color ?? '#81f0d7')
        target.context.fillStyle = gradient
        target.context.fillRect(0, 0, width, height)
        return target.canvas
      }
      if (node.kind === 'noise') {
        const cell = Math.max(1, Math.round((node.scale ?? 30) * Math.max(width, height) / 1600))
        let state = (node.seed ?? 1) >>> 0
        const noise = surface(Math.ceil(width / cell), Math.ceil(height / cell))
        const pixels = noise.context.createImageData(noise.canvas.width, noise.canvas.height)
        for (let i = 0; i < pixels.data.length; i += 4) {
          state = (Math.imul(state, 1664525) + 1013904223) >>> 0
          const value = state >>> 24
          pixels.data[i] = pixels.data[i + 1] = pixels.data[i + 2] = value
          pixels.data[i + 3] = 255
        }
        noise.context.putImageData(pixels, 0, 0)
        target.context.imageSmoothingEnabled = false
        target.context.drawImage(noise.canvas, 0, 0, noise.canvas.width * cell, noise.canvas.height * cell)
        return target.canvas
      }
      if (node.kind === 'grid') {
        target.context.fillStyle = '#101720'
        target.context.fillRect(0, 0, width, height)
        target.context.strokeStyle = node.color ?? '#81f0d7'
        target.context.lineWidth = Math.max(1, width / 1000)
        const step = Math.max(2, (node.scale ?? 30) * Math.max(width, height) / 800)
        target.context.beginPath()
        for (let x = 0; x < width; x += step) { target.context.moveTo(x, 0); target.context.lineTo(x, height) }
        for (let y = 0; y < height; y += step) { target.context.moveTo(0, y); target.context.lineTo(width, y) }
        target.context.stroke()
        return target.canvas
      }
      if (node.kind === 'blend') {
        const base = await input('base')
        const over = await input('over')
        const mask = await input('mask')
        if (base) target.context.drawImage(base, 0, 0)
        if (over) {
          const layer = surface(width, height)
          layer.context.drawImage(over, 0, 0)
          if (mask) {
            layer.context.globalCompositeOperation = 'destination-in'
            layer.context.drawImage(mask, 0, 0)
          }
          target.context.globalAlpha = (node.opacity ?? 100) / 100
          target.context.globalCompositeOperation = node.blendMode === undefined || node.blendMode === 'normal' ? 'source-over' : node.blendMode
          target.context.drawImage(layer.canvas, 0, 0)
        }
      } else {
        const image = await input('image')
        signal.throwIfAborted()
        if (!image) return target.canvas
        if (node.kind === 'transform') {
          target.context.save()
          target.context.translate(width * (.5 + (node.shiftX ?? 0) / 100), height * (.5 + (node.shiftY ?? 0) / 100))
          target.context.rotate((node.rotation ?? 0) * Math.PI / 180)
          const zoom = (node.zoom ?? 100) / 100
          target.context.scale(zoom, zoom)
          target.context.drawImage(image, -width / 2, -height / 2)
          target.context.restore()
          return target.canvas
        }
        target.context.drawImage(image, 0, 0)
        if (node.kind === 'effect') await apply(target.context, project.effects.find(effect => effect.id === id)!)
        if (node.kind === 'displacement') {
          const shiftX = node.shiftX ?? 8
          const shiftY = node.shiftY ?? 0
          if (shiftX || shiftY) {
            const map = await input('map')
            signal.throwIfAborted()
            if (map) displace(target.context, map, shiftX, shiftY)
          }
        }
        if (node.kind === 'mask') {
          const pixels = target.context.getImageData(0, 0, width, height)
          for (let i = 0; i < pixels.data.length; i += 4) {
            const luminance = pixels.data[i] * .2126 + pixels.data[i + 1] * .7152 + pixels.data[i + 2] * .0722
            const threshold = (node.threshold ?? 0) * 2.55
            pixels.data[i + 3] = pixels.data[i + 3] * Math.max(0, luminance - threshold) / Math.max(1, 255 - threshold)
            pixels.data[i] = pixels.data[i + 1] = pixels.data[i + 2] = 255
          }
          target.context.putImageData(pixels, 0, 0)
        }
      }
      return target.canvas
    })()
    cache.set(id, task)
    return task
  }
  const canvas = await evaluate('output')
  signal.throwIfAborted()
  return { canvas, texts }
}
