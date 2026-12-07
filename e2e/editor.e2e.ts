import { expect, test } from '@playwright/test'
import { readFile } from 'node:fs/promises'

test('edits a masked graph and restores its settings and image', async ({ page }) => {
  await page.goto('/')
  await expect(page.getByText('Preview ready')).toBeVisible()
  await page.getByRole('button', { name: 'Masked Pixel Sort' }).click()
  await expect(page.getByText('Preview ready')).toBeVisible()
  await page.getByRole('button', { name: 'Open effect graph' }).click()
  await page.getByRole('combobox', { name: 'Blend mode' }).selectOption('difference')
  await page.getByRole('slider', { name: 'Opacity' }).fill('70')
  await page.getByRole('button', { name: '+ Noise' }).click()
  await page.getByRole('spinbutton', { name: 'Seed' }).fill('42')
  await page.getByRole('button', { name: 'Done', exact: true }).click()
  await expect(page.getByText('Preview ready')).toBeVisible()
  const image = await page.locator('canvas').evaluate(canvas => canvas.toDataURL())
  await page.getByRole('button', { name: 'Export', exact: true }).click()
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: 'Project file' }).click(),
  ])
  const file = await readFile(await download.path())
  const project = JSON.parse(file.toString())
  expect(project.graph.nodes.find((node: { kind: string }) => node.kind === 'blend').blendMode).toBe('difference')
  expect(project.graph.nodes.find((node: { kind: string }) => node.kind === 'noise').seed).toBe(42)
  await page.getByRole('button', { name: 'Xerox' }).click()
  await page.locator('input[accept=".glitchproj"]').setInputFiles({ name: 'project.glitchproj', mimeType: 'application/json', buffer: file })
  await expect(page.getByText('Project opened')).toBeVisible()
  await expect(page.getByText('Preview ready')).toBeVisible()
  expect(await page.locator('canvas').evaluate(canvas => canvas.toDataURL())).toBe(image)
})

test('undo groups repeated slider changes', async ({ page }) => {
  await page.goto('/')
  await expect(page.getByText('Preview ready')).toBeVisible()
  const slider = page.getByRole('slider', { name: 'Density' })
  const original = await slider.inputValue()
  await slider.focus()
  await page.keyboard.down('ArrowLeft')
  await page.keyboard.down('ArrowLeft')
  await page.keyboard.down('ArrowLeft')
  await page.keyboard.up('ArrowLeft')
  await expect(slider).not.toHaveValue(original)
  await page.getByRole('button', { name: 'Undo', exact: true }).click()
  await expect(slider).toHaveValue(original)
})

test('renders Transform and Displacement and exposes their graph controls', async ({ page }) => {
  await page.goto('/')
  const image = await page.evaluate(() => {
    const canvas = document.createElement('canvas')
    canvas.width = 100
    canvas.height = 100
    const context = canvas.getContext('2d')!
    context.fillStyle = '#ff0000'
    context.fillRect(0, 0, 50, 100)
    context.fillStyle = '#0000ff'
    context.fillRect(50, 0, 50, 100)
    return canvas.toDataURL()
  })
  const nodes = [
    { id: 'source', kind: 'source', x: 0, y: 0 },
    { id: 'transform', kind: 'transform', x: 180, y: 0, shiftX: 20 },
    { id: 'map', kind: 'gradient', x: 180, y: 240, color: '#ffffff', color2: '#ffffff' },
    { id: 'warp', kind: 'displacement', x: 390, y: 0, shiftX: 20 },
    { id: 'output', kind: 'output', x: 590, y: 0 },
  ]
  const edges = [
    { source: 'source', target: 'transform', input: 'image' },
    { source: 'transform', target: 'warp', input: 'image' },
    { source: 'map', target: 'warp', input: 'map' },
    { source: 'warp', target: 'output', input: 'image' },
  ]
  await page.locator('input[accept=".glitchproj"]').setInputFiles({
    name: 'warp.glitchproj',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify({ version: 1, name: 'Warp', source: image, effects: [], graph: { nodes, edges } })),
  })
  await expect(page.getByText('Project opened')).toBeVisible()
  await expect(page.getByText('Preview ready')).toBeVisible()
  const pixel = (x: number) => page.locator('canvas').evaluate((canvas, x) => Array.from(canvas.getContext('2d')!.getImageData(x, 50, 1, 1).data), x)
  expect(await pixel(10)).toEqual([0, 0, 0, 0])
  expect(await pixel(80)).toEqual([255, 0, 0, 255])
  expect(await pixel(95)).toEqual([0, 0, 255, 255])
  await page.getByRole('button', { name: 'Open effect graph' }).click()
  const warp = page.getByTestId('rf__node-warp')
  await expect(warp.getByText('map', { exact: true })).toBeVisible()
  await warp.getByRole('slider', { name: 'Shift X' }).fill('0')
  await page.getByRole('button', { name: 'Done', exact: true }).click()
  await expect(page.getByText('Preview ready')).toBeVisible()
  expect(await pixel(80)).toEqual([0, 0, 255, 255])
})

test('exports Braille text and a resized JPEG', async ({ page }) => {
  await page.goto('/')
  await expect(page.getByText('Preview ready')).toBeVisible()
  await page.getByRole('button', { name: 'Add effect' }).click()
  await page.getByRole('button', { name: 'Braille', exact: true }).click()
  await expect(page.getByText('Preview ready')).toBeVisible()
  await page.getByRole('button', { name: 'Export', exact: true }).click()
  const [textFile] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: 'ASCII / Braille text' }).click(),
  ])
  expect((await readFile(await textFile.path(), 'utf8'))).toMatch(/[\u2800-\u28ff]/)
  await page.getByRole('button', { name: 'Export', exact: true }).click()
  await page.getByRole('combobox', { name: 'Export resolution' }).selectOption('800')
  const [image] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: 'JPEG image' }).click(),
  ])
  const bytes = await readFile(await image.path())
  expect(bytes.subarray(0, 3)).toEqual(Buffer.from([0xff, 0xd8, 0xff]))
  const dimensions = await page.evaluate(async data => {
    const blob = new Blob([new Uint8Array(data)], { type: 'image/jpeg' })
    const bitmap = await createImageBitmap(blob)
    return [bitmap.width, bitmap.height]
  }, [...bytes])
  expect(Math.max(...dimensions)).toBe(800)
})

test('renders each new static filter', async ({ page }) => {
  await page.goto('/')
  await expect(page.getByText('Preview ready')).toBeVisible()
  for (const effect of ['Halftone', 'Pixelate', 'Color Levels', 'VHS']) {
    await page.getByRole('button', { name: 'Add effect' }).click()
    await page.getByRole('button', { name: effect, exact: true }).click()
    await expect(page.getByText('Preview ready')).toBeVisible()
    await expect(page.getByRole('alert')).toHaveCount(0)
    await page.getByRole('button', { name: 'Remove effect' }).click()
    await expect(page.getByText('Preview ready')).toBeVisible()
  }
})

test('crops and adjusts the input without changing the saved source', async ({ page }) => {
  await page.goto('/')
  const image = await page.evaluate(() => {
    const canvas = document.createElement('canvas')
    canvas.width = 100
    canvas.height = 80
    const context = canvas.getContext('2d')!
    context.fillStyle = '#808080'
    context.fillRect(0, 0, 100, 80)
    return canvas.toDataURL()
  })
  const project = { version: 1, name: 'Crop', source: image, effects: [] }
  await page.locator('input[accept=".glitchproj"]').setInputFiles({ name: 'crop.glitchproj', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(project)) })
  await expect(page.getByText('Project opened')).toBeVisible()
  await expect(page.getByText('Preview ready')).toBeVisible()
  await page.getByRole('button', { name: 'Image settings' }).click()
  await page.getByRole('slider', { name: 'Crop left' }).fill('20')
  await page.getByRole('slider', { name: 'Brightness' }).fill('150')
  await expect(page.getByText('Preview ready')).toBeVisible()
  expect(await page.locator('canvas').evaluate(canvas => [canvas.width, canvas.height])).toEqual([80, 80])
  const pixel = await page.locator('canvas').evaluate(canvas => canvas.getContext('2d')!.getImageData(1, 1, 1, 1).data[0])
  expect(pixel).toBeGreaterThan(128)
  await page.getByRole('button', { name: 'Original', exact: true }).click()
  await expect(page.locator('.original img')).toHaveAttribute('style', /left: -25%/)
  await page.getByRole('button', { name: 'Export', exact: true }).click()
  const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Project file' }).click()])
  const saved = JSON.parse((await readFile(await download.path())).toString())
  expect(saved.source).toBe(image)
  expect(saved.imageSettings.cropLeft).toBe(20)
})

test('animates effect parameters, restores keyframes and exports a frame sequence', async ({ page }) => {
  await page.goto('/')
  const image = await page.evaluate(() => {
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = 24
    const context = canvas.getContext('2d')!
    context.fillStyle = '#ff0000'
    context.fillRect(0, 0, 12, 24)
    context.fillStyle = '#00ffff'
    context.fillRect(12, 0, 12, 24)
    return canvas.toDataURL()
  })
  const effect = { id: 'rgb', type: 'rgb', enabled: true, amount: 0, secondary: 0, mode: 'Split', color: '#67E8D5', glyphs: ' .#' }
  await page.locator('input[accept=".glitchproj"]').setInputFiles({ name: 'animation.glitchproj', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify({ version: 1, name: 'Animation', source: image, effects: [effect] })) })
  await expect(page.getByText('Project opened')).toBeVisible()
  await page.getByRole('button', { name: 'Timeline', exact: true }).click()
  await page.getByRole('spinbutton', { name: 'Duration' }).fill('1')
  await page.getByRole('combobox', { name: 'FPS' }).selectOption('12')
  await page.getByRole('button', { name: 'Set key' }).first().click()
  await page.getByRole('slider', { name: 'Playhead' }).fill('12')
  await page.getByRole('slider', { name: 'Offset' }).fill('100')
  await page.getByRole('button', { name: 'Set key' }).first().click()
  await page.getByRole('slider', { name: 'Playhead' }).fill('0')
  await expect(page.getByText('Preview ready')).toBeVisible()
  const first = await page.locator('canvas').evaluate(canvas => canvas.toDataURL())
  await page.getByRole('slider', { name: 'Playhead' }).fill('12')
  await expect(page.getByText('Preview ready')).toBeVisible()
  expect(await page.locator('canvas').evaluate(canvas => canvas.toDataURL())).not.toBe(first)
  await page.getByRole('button', { name: 'Export', exact: true }).click()
  const [projectDownload] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Project file' }).click()])
  const file = await readFile(await projectDownload.path())
  expect(JSON.parse(file.toString()).animation.tracks[0].keys).toEqual([{ frame: 0, value: 0 }, { frame: 12, value: 100 }])
  await page.locator('input[accept=".glitchproj"]').setInputFiles({ name: 'saved.glitchproj', mimeType: 'application/json', buffer: file })
  await expect(page.getByText('Project opened')).toBeVisible()
  await expect(page.getByText('Preview ready')).toBeVisible()
  await page.getByRole('button', { name: 'Export', exact: true }).click()
  await page.getByRole('combobox', { name: 'Export resolution' }).selectOption('800')
  const [archive] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'PNG sequence (ZIP)' }).click()])
  const { unzipSync } = await import('fflate')
  const frames = unzipSync(new Uint8Array(await readFile(await archive.path())))
  expect(Object.keys(frames)).toHaveLength(12)
  expect(Array.from(frames['frame-00001.png'].slice(0, 8))).toEqual([137, 80, 78, 71, 13, 10, 26, 10])
  expect(Buffer.from(frames['frame-00001.png'])).not.toEqual(Buffer.from(frames['frame-00012.png']))
})

test('exports a playable WebM with the requested duration and frame rate', async ({ page }) => {
  await page.goto('/')
  const image = await page.evaluate(() => {
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = 32
    canvas.getContext('2d')!.fillRect(0, 0, 32, 32)
    return canvas.toDataURL()
  })
  const project = { version: 1, name: 'Video', source: image, effects: [], animation: { duration: 1, fps: 12, tracks: [] } }
  await page.locator('input[accept=".glitchproj"]').setInputFiles({ name: 'video.glitchproj', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(project)) })
  await expect(page.getByText('Preview ready')).toBeVisible()
  await page.getByRole('button', { name: 'Export', exact: true }).click()
  await page.getByRole('combobox', { name: 'Export resolution' }).selectOption('800')
  const [file] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'WebM video' }).click()])
  const { execFileSync } = await import('node:child_process')
  const metadata = JSON.parse(execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'stream=codec_name,avg_frame_rate,nb_read_frames:format=duration', '-count_frames', '-of', 'json', await file.path()], { encoding: 'utf8' }))
  expect(metadata.streams[0].codec_name).toBe('vp9')
  expect(metadata.streams[0].nb_read_frames).toBe('12')
  expect(Number(metadata.format.duration)).toBeCloseTo(1, 1)
})

test('imports video and renders its frames while scrubbing', async ({ page }, testInfo) => {
  const { execFileSync } = await import('node:child_process')
  const path = testInfo.outputPath('fixture.webm')
  execFileSync('ffmpeg', ['-v', 'error', '-f', 'lavfi', '-i', 'testsrc=size=64x64:rate=12:duration=1', '-c:v', 'libvpx', '-deadline', 'realtime', path])
  const video = await readFile(path)
  await page.goto('/')
  await page.locator('input[accept="video/*"]').setInputFiles({ name: 'clip.webm', mimeType: 'video/webm', buffer: video })
  await expect(page.getByText('Video loaded')).toBeVisible()
  await expect(page.getByText('Preview ready')).toBeVisible()
  await page.getByRole('button', { name: 'Timeline', exact: true }).click()
  await page.getByRole('slider', { name: 'Playhead' }).fill('0')
  await expect(page.getByText('Preview ready')).toBeVisible()
  const first = await page.locator('canvas').evaluate(canvas => canvas.toDataURL())
  await page.getByRole('slider', { name: 'Playhead' }).fill('20')
  await expect(page.getByText('Preview ready')).toBeVisible()
  expect(await page.locator('canvas').evaluate(canvas => canvas.toDataURL())).not.toBe(first)
  await page.getByRole('button', { name: 'Export', exact: true }).click()
  const [file] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Project file' }).click()])
  const project = JSON.parse((await readFile(await file.path())).toString())
  expect(project.source).toMatch(/^data:video\/webm;base64,/)
  await page.locator('input[accept=".glitchproj"]').setInputFiles({ name: 'video.glitchproj', mimeType: 'application/json', buffer: await readFile(await file.path()) })
  await expect(page.getByText('Project opened')).toBeVisible()
  await expect(page.getByText('Preview ready')).toBeVisible()
})

test('exports a playable MP4 where AVC is supported', async ({ page }) => {
  await page.goto('/')
  const supported = await page.evaluate(async () => {
    if (typeof VideoEncoder === 'undefined') return false
    return (await VideoEncoder.isConfigSupported({ codec: 'avc1.42001f', width: 800, height: 800, bitrate: 3000000, framerate: 12 })).supported
  })
  test.skip(!supported, 'The browser does not support AVC encoding.')
  const image = await page.evaluate(() => {
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = 32
    canvas.getContext('2d')!.fillRect(0, 0, 32, 32)
    return canvas.toDataURL()
  })
  const project = { version: 1, name: 'Video', source: image, effects: [], animation: { duration: 1, fps: 12, tracks: [] } }
  await page.locator('input[accept=".glitchproj"]').setInputFiles({ name: 'video.glitchproj', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(project)) })
  await expect(page.getByText('Preview ready')).toBeVisible()
  await page.getByRole('button', { name: 'Export', exact: true }).click()
  await page.getByRole('combobox', { name: 'Export resolution' }).selectOption('800')
  const [file] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'MP4 video' }).click()])
  const { execFileSync } = await import('node:child_process')
  const metadata = JSON.parse(execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'stream=codec_name,nb_read_frames:format=duration', '-count_frames', '-of', 'json', await file.path()], { encoding: 'utf8' }))
  expect(metadata.streams[0].codec_name).toBe('h264')
  expect(metadata.streams[0].nb_read_frames).toBe('12')
  expect(Number(metadata.format.duration)).toBeCloseTo(1, 1)
})
