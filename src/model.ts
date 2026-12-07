import { validateGraph, type Graph } from './graph'
import { validateAnimation, type Animation } from './animation'

export type EffectType = 'sort' | 'ascii' | 'rgb' | 'dither' | 'crt' | 'mosh' | 'braille' | 'halftone' | 'pixelate' | 'palette' | 'vhs'
export type Effect = {
  id: string
  type: EffectType
  enabled: boolean
  amount: number
  secondary: number
  mode: string
  color: string
  glyphs: string
  background?: string
  cellAspect?: number
}
export type ImageSettings = { brightness: number; contrast: number; cropLeft: number; cropTop: number; cropRight: number; cropBottom: number }
export type Project = { version: 1; name: string; source: string; effects: Effect[]; graph?: Graph; imageSettings?: ImageSettings; animation?: Animation }

export const defaultImageSettings: ImageSettings = { brightness: 100, contrast: 100, cropLeft: 0, cropTop: 0, cropRight: 0, cropBottom: 0 }

function validImageSettings(value: ImageSettings) {
  return ['brightness', 'contrast'].every(key => {
    const number = value[key as 'brightness' | 'contrast']
    return Number.isFinite(number) && number >= 0 && number <= 200
  }) && ['cropLeft', 'cropTop', 'cropRight', 'cropBottom'].every(key => {
    const number = value[key as 'cropLeft' | 'cropTop' | 'cropRight' | 'cropBottom']
    return Number.isFinite(number) && number >= 0 && number <= 45
  })
}

export const effects: Record<EffectType, { name: string; description: string; control: string; secondary: string; amount: number; value: number; modes: string[] }> = {
  braille: { name: 'Braille', description: 'Render images using eight-dot Unicode cells.', control: 'Density', secondary: 'Threshold', amount: 54, value: 45, modes: ['Monochrome'] },
  halftone: { name: 'Halftone', description: 'Convert tones to a printed dot pattern.', control: 'Dot size', secondary: 'Contrast', amount: 35, value: 50, modes: ['Dots'] },
  pixelate: { name: 'Pixelate', description: 'Reduce the image to blocks of color.', control: 'Pixel size', secondary: 'Offset', amount: 25, value: 0, modes: ['Blocks'] },
  palette: { name: 'Color Levels', description: 'Reduce the number of colors per channel.', control: 'Levels', secondary: 'Mix', amount: 35, value: 100, modes: ['RGB'] },
  vhs: { name: 'VHS', description: 'Add scanlines, noise and tape distortion.', control: 'Distortion', secondary: 'Noise', amount: 40, value: 35, modes: ['Tape'] },
  sort: { name: 'Pixel Sort', description: 'Sort bands of pixels by brightness.', control: 'Intensity', secondary: 'Threshold', amount: 25, value: 38, modes: ['Horizontal', 'Vertical'] },
  ascii: { name: 'ASCII Render', description: 'Convert luminance into a grid of characters.', control: 'Density', secondary: 'Contrast', amount: 54, value: 60, modes: ['Monochrome', 'Source color'] },
  rgb: { name: 'RGB Shift', description: 'Separate color channels to create chromatic fringes.', control: 'Offset', secondary: 'Angle', amount: 14, value: 0, modes: ['Split'] },
  dither: { name: 'Ordered Dither', description: 'Build limited-palette tones with a repeating matrix.', control: 'Pixel size', secondary: 'Levels', amount: 20, value: 32, modes: ['Matrix'] },
  crt: { name: 'CRT', description: 'Add scanlines and falloff to the image.', control: 'Scanlines', secondary: 'Falloff', amount: 38, value: 36, modes: ['Display'] },
  mosh: { name: 'Block Mosh', description: 'Tear and displace bands of image blocks.', control: 'Displacement', secondary: 'Block size', amount: 45, value: 36, modes: ['Blocks'] },
}

export const standardGlyphs = ' .,:;!+*?%#@'
export const glyphSets = [
  { label: 'Standard ramp', value: standardGlyphs },
  { label: 'Block shades', value: ' ░▒▓█' },
  { label: 'Binary', value: ' 01' },
  { label: 'Terminal', value: ' .-+xX$#' },
]

export function newEffect(type: EffectType, overrides: Partial<Effect> = {}): Effect {
  const definition = effects[type]
  return { id: crypto.randomUUID(), type, enabled: true, amount: definition.amount, secondary: definition.value, mode: definition.modes[0], color: '#67E8D5', glyphs: standardGlyphs, ...overrides }
}

export const presets = [
  { name: 'Blackletter Scan', tone: '#e5e3d7', sample: '†⌗', make: () => [newEffect('ascii', { color: '#e5e3d7', glyphs: ' .:+†‡⌗█' }), newEffect('crt', { amount: 25 })] },
  { name: 'Concrete Raster', tone: '#e6d9bd', sample: '●◼', make: () => [newEffect('halftone', { color: '#e6d9bd', amount: 55 }), newEffect('vhs', { amount: 15 })] },
  { name: 'Type Field', tone: '#d9b3ff', sample: '▒✣', make: () => [newEffect('mosh', { amount: 18 }), newEffect('braille', { color: '#d9b3ff', amount: 55 })] },
  { name: 'Terminal', tone: '#70ebd7', sample: '░▒▓', make: () => [newEffect('sort'), newEffect('ascii'), newEffect('rgb')] },
  { name: 'Xerox', tone: '#e9e3ce', sample: '◩◫', make: () => [newEffect('dither', { color: '#e9e3ce', amount: 16 }), newEffect('crt', { amount: 16 })] },
  { name: 'Broken Signal', tone: '#ff876c', sample: '▰≋', make: () => [newEffect('mosh'), newEffect('sort', { amount: 64 }), newEffect('rgb', { amount: 54, secondary: 8 })] },
  { name: 'Nocturne', tone: '#b5a2ff', sample: '✣⌗', make: () => [newEffect('ascii', { color: '#b5a2ff', glyphs: ' .:+*✣⌗█', amount: 45 }), newEffect('crt'), newEffect('rgb', { amount: 7 })] },
]

export const demoSource = '/orbital-demo.webp'
export function isProject(value: unknown): value is Project {
  if (!value || typeof value !== 'object') return false
  const p = value as Project
  return p.version === 1 && typeof p.name === 'string' && (p.source === demoSource || typeof p.source === 'string' && /^data:(?:image|video)\/[\w.+-]+;base64,/.test(p.source)) &&
    Array.isArray(p.effects) && p.effects.length <= 24 && new Set(p.effects.map(effect => effect?.id)).size === p.effects.length &&
    p.effects.every(effect => effect && Object.hasOwn(effects, effect.type) && typeof effect.id === 'string' &&
      typeof effect.enabled === 'boolean' && Number.isFinite(effect.amount) && effect.amount >= 0 && effect.amount <= 100 &&
      Number.isFinite(effect.secondary) && effect.secondary >= 0 && effect.secondary <= 100 &&
      effects[effect.type].modes.includes(effect.mode) && /^#[a-f\d]{6}$/i.test(effect.color) &&
      typeof effect.glyphs === 'string' && effect.glyphs.length <= 180 &&
      (effect.background === undefined || /^#[a-f\d]{6}$/i.test(effect.background)) &&
      (effect.cellAspect === undefined || Number.isFinite(effect.cellAspect) && effect.cellAspect >= 30 && effect.cellAspect <= 100)) &&
    (p.graph === undefined || validateGraph(p.graph, p.effects)) &&
    (p.imageSettings === undefined || !!p.imageSettings && validImageSettings(p.imageSettings)) &&
    (p.animation === undefined || validateAnimation(p.animation, p.effects.map(effect => effect.id)))
}

function openStorage(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open('signal-lab', 1)
    request.onupgradeneeded = () => request.result.createObjectStore('projects')
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
  })
}

export async function savedProject(): Promise<Project | undefined> {
  const db = await openStorage()
  return new Promise((resolve, reject) => {
    const transaction = db.transaction('projects')
    const request = transaction.objectStore('projects').get('current')
    request.onsuccess = () => resolve(isProject(request.result) ? request.result : undefined)
    request.onerror = () => reject(request.error)
    transaction.oncomplete = transaction.onabort = () => db.close()
  })
}

export async function saveProject(project: Project): Promise<void> {
  const db = await openStorage()
  return new Promise((resolve, reject) => {
    const transaction = db.transaction('projects', 'readwrite')
    transaction.objectStore('projects').put(project, 'current')
    transaction.oncomplete = () => { db.close(); resolve() }
    transaction.onabort = () => { db.close(); reject(transaction.error) }
  })
}
