import { useEffect, useLayoutEffect, useRef, useState, type ChangeEvent, type CSSProperties, type ReactNode } from 'react'
import { createRoot } from 'react-dom/client'
import { Activity, ArrowDown, ArrowDownToLine, ArrowLeftRight, ArrowUp, ChevronDown, ChevronRight, CircleHelp, Code2, Download, Ellipsis, Eye, EyeOff, FileImage, FolderOpen, Grid2X2, ImagePlus, Layers3, Maximize, Minus, Plus, Radio, ScanLine, SlidersHorizontal, Split, Trash2, Type, Upload, X } from 'lucide-react'
import { defaultImageSettings, demoSource, effects, glyphSets, isProject, newEffect, presets, savedProject, saveProject, type Effect, type EffectType, type Project } from './model'
import { loadVideoFrame, renderProject } from './render'
import './style.css'
import { GraphEditor } from './GraphEditor'
import { linearGraph } from './graph'
import { commit, undo, redo } from './history'
import { Zip, ZipPassThrough } from 'fflate'
import { BufferTarget, CanvasSource, canEncodeVideo, Mp4OutputFormat, Output, Quality, WebMOutputFormat } from 'mediabunny'
import { defaultAnimation, projectAtFrame, type Track } from './animation'

const effectIcons = { braille: Type, halftone: Grid2X2, pixelate: Grid2X2, palette: SlidersHorizontal, vhs: ScanLine, sort: ArrowLeftRight, ascii: Type, rgb: Split, dither: Grid2X2, crt: ScanLine, mosh: Activity }
const shortNames = { braille: 'BRAILLE', halftone: 'HALFTONE', pixelate: 'PIXELATE', palette: 'LEVELS', vhs: 'VHS', sort: 'PIXEL SORT', ascii: 'ASCII', rgb: 'RGB SHIFT', dither: 'DITHER', crt: 'CRT', mosh: 'MOSH' }
const tones = { braille: '#81eddb', halftone: '#efe1ad', pixelate: '#89b6ff', palette: '#b7a3ff', vhs: '#f48eaf', sort: '#ffac84', ascii: '#81eddb', rgb: '#b7a3ff', dither: '#efe1ad', crt: '#89b6ff', mosh: '#f48eaf' }
const initial: Project = { version: 1, name: 'Orbital Study', source: demoSource, effects: presets.find(preset => preset.name === 'Terminal')!.make() }

const iconSize = 16
function IconButton({ title, children, onClick, disabled, active }: { title: string; children: ReactNode; onClick: () => void; disabled?: boolean; active?: boolean }) {
  return <button className={`icon-button ${active ? 'active' : ''}`} type="button" title={title} aria-label={title} aria-pressed={active} disabled={disabled} onClick={onClick}>{children}</button>
}

function download(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = name
  link.click()
  window.setTimeout(() => URL.revokeObjectURL(url), 3000)
}

function readPhoto(file: Blob) {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result))
    reader.onerror = () => reject(new Error('The image could not be opened.'))
    reader.readAsDataURL(file)
  })
}

function decode(source: string) {
  if (source.startsWith('data:video/')) return loadVideoFrame(source, 0).then(video => {
    video.removeAttribute('src')
    video.load()
  })
  const img = new Image()
  img.src = source
  return img.decode()
}

function Slider({ name, value, onChange, unit = '%', min = 0, max = 100 }: { name: string; value: number; onChange: (value: number, grouped: boolean) => void; unit?: string; min?: number; max?: number }) {
  const changing = useRef(false)
  return <label className="slider-field">
    <span>{name}<output>{unit === '°' ? Math.round(value * 3.6) : value}{unit}</output></span>
    <input type="range" aria-label={name} min={min} max={max} value={value} onPointerDown={() => { changing.current = false }} onPointerUp={() => { changing.current = false }} onPointerCancel={() => { changing.current = false }} onKeyUp={() => { changing.current = false }} onBlur={() => { changing.current = false }} onChange={event => { onChange(+event.target.value, changing.current); changing.current = true }} style={{ '--fill': `${(value - min) * 100 / (max - min)}%` } as CSSProperties} />
  </label>
}

function App() {
  const [history, setHistory] = useState({ past: [] as Project[], present: initial, future: [] as Project[] })
  const project = history.present
  function setProject(update: Project | ((current: Project) => Project), grouped = false) {
    setHistory(current => commit(current, typeof update === 'function' ? update(current.present) : update, grouped))
  }
  const [selectedId, setSelectedId] = useState(initial.effects[1].id)
  const [ready, setReady] = useState(false)
  const [saveState, setSaveState] = useState('LOCAL SESSION')
  const [preset, setPreset] = useState('Terminal')
  const [result, setResult] = useState<Awaited<ReturnType<typeof renderProject>>>()
  const [settledProject, setSettledProject] = useState<Project>()
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [view, setView] = useState<'output' | 'source' | 'compare'>('output')
  const [split, setSplit] = useState(50)
  const [zoom, setZoom] = useState(100)
  const [pan, setPan] = useState({ x: 0, y: 0 })
  const panStart = useRef<{ x: number; y: number; originX: number; originY: number } | null>(null)
  const [dragging, setDragging] = useState(false)
  const [sourceSettingsOpen, setSourceSettingsOpen] = useState(false)
  const [graphOpen, setGraphOpen] = useState(false)
  const [exportSize, setExportSize] = useState(1600)
  const [jpegQuality, setJpegQuality] = useState(90)
  const [exporting, setExporting] = useState(false)
  const [exportProgress, setExportProgress] = useState('')
  const exportController = useRef<AbortController | null>(null)
  const [timelineOpen, setTimelineOpen] = useState(false)
  const [frame, setFrame] = useState(0)
  const [playing, setPlaying] = useState(false)
  const [settledFrame, setSettledFrame] = useState(-1)
  const playbackState = useRef({ current: 0, settled: -1 })
  const [menu, setMenu] = useState<'add' | 'export' | 'project' | null>(null)
  const uploadRef = useRef<HTMLInputElement>(null)
  const projectRef = useRef<HTMLInputElement>(null)
  const videoRef = useRef<HTMLInputElement>(null)
  const originalVideoRef = useRef<HTMLVideoElement>(null)
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const importVersion = useRef(0)
  const fileVersion = useRef(0)
  const selected = project.effects.find(effect => effect.id === selectedId)
  const selectedIndex = project.effects.findIndex(effect => effect.id === selectedId)
  const animation = project.animation ?? defaultAnimation
  const currentFrame = Math.min(frame, animation.duration * animation.fps)
  const rendering = !ready || settledProject !== project || settledFrame !== currentFrame
  playbackState.current = { current: currentFrame, settled: settledProject === project ? settledFrame : -1 }

  useEffect(() => {
    let active = true
    savedProject().then(saved => {
      if (!active || !saved || fileVersion.current) return
      setHistory({ past: [], present: saved, future: [] })
      setSelectedId(saved.effects.find(effect => effect.type === 'ascii')?.id ?? saved.effects[0]?.id ?? '')
      setPreset(saved.effects.map(effect => effect.type).join() === 'sort,ascii,rgb' ? 'Terminal' : '')
    }).catch(() => { if (active) setSaveState('STORAGE UNAVAILABLE') }).finally(() => { if (active) setReady(true) })
    return () => { active = false }
  }, [])

  useEffect(() => {
    if (!project.effects.some(effect => effect.id === selectedId)) {
      setSelectedId(project.effects[0]?.id ?? '')
    }
  }, [project.effects, selectedId])

  useEffect(() => {
    if (!ready) return
    let active = true
    setSaveState('SAVING LOCALLY')
    const timeout = window.setTimeout(() => {
      saveProject(project).then(() => { if (active) setSaveState('SAVED LOCALLY') }).catch(() => { if (active) setSaveState('AUTOSAVE UNAVAILABLE') })
    }, 350)
    return () => { active = false; clearTimeout(timeout) }
  }, [project, ready])

  useEffect(() => {
    const controller = new AbortController()
    const timeout = window.setTimeout(() => {
      renderProject(projectAtFrame(project, currentFrame), controller.signal, 1600, false, currentFrame / animation.fps).then(result => {
        if (controller.signal.aborted) return
        setResult(result)
        setError('')
      }).catch((failure: unknown) => {
        if (!controller.signal.aborted) setError(failure instanceof Error ? failure.message : 'Render failed.')
      }).finally(() => { if (!controller.signal.aborted) { setSettledProject(project); setSettledFrame(currentFrame) } })
    }, 22)
    return () => { clearTimeout(timeout); controller.abort() }
  }, [project, currentFrame])

  useEffect(() => {
    const video = originalVideoRef.current
    if (!video || !Number.isFinite(video.duration)) return
    const time = Math.min(currentFrame / animation.fps, Math.max(0, video.duration - .001))
    if (Math.abs(video.currentTime - time) > .001) video.currentTime = time
  }, [project.source, currentFrame, animation.fps, view])

  useLayoutEffect(() => {
    if (!result || !canvasRef.current) return
    const target = canvasRef.current
    target.width = result.canvas.width
    target.height = result.canvas.height
    target.getContext('2d')?.drawImage(result.canvas, 0, 0)
  }, [result])

  useEffect(() => {
    if (!playing) return
    const start = performance.now()
    const first = currentFrame
    let request = 0
    const advance = (now: number) => {
      const total = animation.duration * animation.fps
      if (playbackState.current.current === playbackState.current.settled) {
        setFrame((first + Math.floor((now - start) * animation.fps / 1000)) % total)
      }
      request = requestAnimationFrame(advance)
    }
    request = requestAnimationFrame(advance)
    return () => cancelAnimationFrame(request)
  }, [playing, animation.duration, animation.fps])

  useEffect(() => {
    if (!notice) return
    const timeout = window.setTimeout(() => setNotice(''), 3500)
    return () => clearTimeout(timeout)
  }, [notice])

  useEffect(() => {
    const close = (event: KeyboardEvent) => { if (event.key === 'Escape') setMenu(null) }
    window.addEventListener('keydown', close)
    return () => window.removeEventListener('keydown', close)
  }, [])

  async function importFile(file?: File) {
    if (!file) return
    const version = ++importVersion.current
    fileVersion.current++
    try {
      if (file.name.toLowerCase().endsWith('.glitchproj')) {
        const document: unknown = JSON.parse(await file.text())
        if (!isProject(document)) throw new Error('This project has an unsupported format.')
        await decode(document.source)
        if (version !== importVersion.current) return
        setProject(document)
        setSelectedId(document.effects.find(effect => effect.type === 'ascii')?.id ?? document.effects[0]?.id ?? '')
        setPreset('')
        setNotice('Project opened')
      } else {
        const source = await readPhoto(file)
        if (!source.startsWith('data:image/') && !source.startsWith('data:video/')) throw new Error('Choose an image, video or .glitchproj file.')
        await decode(source)
        if (version !== importVersion.current) return
        setProject(current => ({ ...current, source, name: file.name.replace(/\.[^.]+$/, '') }))
        setNotice(source.startsWith('data:video/') ? 'Video loaded' : 'Image loaded')
      }
      setView('output')
      setZoom(100)
      setPan({ x: 0, y: 0 })
    } catch (failure) {
      if (version === importVersion.current) setNotice(failure instanceof Error ? failure.message : 'Could not open this file.')
    }
  }

  useEffect(() => {
    const paste = (event: ClipboardEvent) => {
      if (event.target instanceof HTMLElement && (event.target.isContentEditable || ['INPUT', 'TEXTAREA'].includes(event.target.tagName))) return
      const file = [...(event.clipboardData?.files ?? [])].find(file => file.type.startsWith('image/'))
      if (file) { event.preventDefault(); void importFile(file) }
    }
    window.addEventListener('paste', paste)
    return () => window.removeEventListener('paste', paste)
  }, [])

  function onFile(event: ChangeEvent<HTMLInputElement>) {
    void importFile(event.target.files?.[0])
    event.target.value = ''
  }

  function change(id: string, values: Partial<Effect>, grouped = false) {
    setProject(current => ({ ...current, effects: current.effects.map(effect => effect.id === id ? { ...effect, ...values } : effect) }), grouped)
  }

  function add(type: EffectType) {
    if (project.effects.length >= 24) { setNotice('The stack is limited to 24 effects.'); return }
    if (project.graph && project.graph.nodes.length >= 50) { setNotice('The graph is limited to 50 nodes.'); return }
    const effect = newEffect(type)
    setProject(current => ({ ...current, effects: [...current.effects, effect], graph: current.graph ? { ...current.graph, nodes: [...current.graph.nodes, { id: effect.id, kind: 'effect', x: 250, y: 250 }] } : undefined }))
    setSelectedId(effect.id)
    setPreset('')
    setMenu(null)
    setView('output')
  }

  function move(direction: number) {
    const next = selectedIndex + direction
    if (selectedIndex < 0 || next < 0 || next >= project.effects.length) return
    const updated = [...project.effects]
    ;[updated[selectedIndex], updated[next]] = [updated[next], updated[selectedIndex]]
    setProject(current => ({ ...current, effects: updated }))
    setPreset('')
  }

  function remove() {
    const updated = project.effects.filter(effect => effect.id !== selectedId)
    setProject(current => ({ ...current, effects: updated, animation: current.animation ? { ...current.animation, tracks: current.animation.tracks.filter(track => track.effectId !== selectedId) } : undefined, graph: current.graph ? { nodes: current.graph.nodes.filter(node => node.id !== selectedId), edges: current.graph.edges.filter(edge => edge.source !== selectedId && edge.target !== selectedId) } : undefined }))
    setSelectedId(updated[Math.min(selectedIndex, updated.length - 1)]?.id ?? '')
    setPreset('')
  }

  function usePreset(entry: typeof presets[number]) {
    const stack = entry.make()
    setProject(current => ({ ...current, effects: stack, graph: undefined, animation: undefined }))
    setSelectedId(stack.find(effect => effect.type === 'ascii')?.id ?? stack[0].id)
    setPreset(entry.name)
    setView('output')
  }

  async function output(format: 'png' | 'jpeg' | 'txt' | 'glitchproj') {
    const filename = project.name.trim().replace(/[^\p{L}\p{N}]+/gu, '-').toLowerCase() || 'signal'
    setMenu(null)
    if (format === 'glitchproj') {
      try {
        let source = project.source
        if (source === demoSource) {
          const response = await fetch(demoSource)
          if (!response.ok) throw new Error('Demo image unavailable')
          source = await readPhoto(await response.blob())
        }
        download(new Blob([JSON.stringify({ ...project, source })], { type: 'application/json' }), `${filename}.glitchproj`)
        setNotice('Project saved')
      } catch {
        setNotice('The project could not be saved.')
      }
    } else if (result && !rendering && !error) {
      if (format === 'txt') {
        const text = result.texts.get(selectedId) ?? [...result.texts.values()].at(-1)
        if (text !== undefined) download(new Blob([text + '\n'], { type: 'text/plain;charset=utf-8' }), `${filename}.txt`)
      } else {
        setExporting(true)
        try {
          const output = await renderProject(projectAtFrame(project, currentFrame), new AbortController().signal, exportSize, true, currentFrame / animation.fps)
          const canvas = format === 'jpeg' ? document.createElement('canvas') : output.canvas
          if (format === 'jpeg') {
            canvas.width = output.canvas.width
            canvas.height = output.canvas.height
            const context = canvas.getContext('2d')
            if (!context) throw new Error('Canvas unavailable')
            context.fillStyle = '#070e10'
            context.fillRect(0, 0, canvas.width, canvas.height)
            context.drawImage(output.canvas, 0, 0)
          }
          const blob = await new Promise<Blob | null>(resolve => canvas.toBlob(resolve, format === 'jpeg' ? 'image/jpeg' : 'image/png', jpegQuality / 100))
          if (!blob) throw new Error('Encoding failed')
          download(blob, `${filename}.${format === 'jpeg' ? 'jpg' : 'png'}`)
        } catch {
          setNotice('The image could not be exported at this size.')
        } finally {
          setExporting(false)
        }
      }
    }
  }

  async function exportVideo(format: 'mp4' | 'webm') {
    setPlaying(false)
    setMenu(null)
    setExporting(true)
    const controller = new AbortController()
    exportController.current = controller
    let output: Output | undefined
    try {
      const first = await renderProject(projectAtFrame(project, 0), controller.signal, exportSize, true)
      const canvas = document.createElement('canvas')
      canvas.width = Math.ceil(first.canvas.width / 2) * 2
      canvas.height = Math.ceil(first.canvas.height / 2) * 2
      const context = canvas.getContext('2d')
      if (!context) throw new Error('Canvas unavailable')
      const codec = format === 'mp4' ? 'avc' : 'vp9'
      const quality = new Quality('high')
      if (!await canEncodeVideo(codec, { width: canvas.width, height: canvas.height, frameRate: animation.fps, quality })) {
        throw new Error(`${format.toUpperCase()} encoding is unavailable at this resolution.`)
      }
      const target = new BufferTarget()
      output = new Output({ format: format === 'mp4' ? new Mp4OutputFormat() : new WebMOutputFormat(), target })
      const video = new CanvasSource(canvas, { codec, quality })
      output.addVideoTrack(video)
      await output.start()
      const total = animation.duration * animation.fps
      for (let index = 0; index < total; index++) {
        controller.signal.throwIfAborted()
        setExportProgress(`Frame ${index + 1} / ${total}`)
        const rendered = index === 0 ? first : await renderProject(projectAtFrame(project, index), controller.signal, exportSize, true, index / animation.fps)
        context.fillStyle = '#070e10'
        context.fillRect(0, 0, canvas.width, canvas.height)
        context.drawImage(rendered.canvas, 0, 0)
        await video.add(index / animation.fps, 1 / animation.fps)
      }
      controller.signal.throwIfAborted()
      await output.finalize()
      if (!target.buffer) throw new Error('Video encoding produced no data.')
      const filename = project.name.trim().replace(/[^\p{L}\p{N}]+/gu, '-').toLowerCase() || 'signal'
      download(new Blob([target.buffer], { type: format === 'mp4' ? 'video/mp4' : 'video/webm' }), `${filename}.${format}`)
      setNotice('Video exported')
    } catch (failure) {
      if (output && output.state !== 'finalized' && output.state !== 'canceled') await output.cancel().catch(() => {})
      setNotice(controller.signal.aborted ? 'Video export cancelled' : failure instanceof Error ? failure.message : 'Video export failed')
    } finally {
      exportController.current = null
      setExportProgress('')
      setExporting(false)
    }
  }

  async function exportSequence() {
    setPlaying(false)
    setMenu(null)
    setExporting(true)
    const controller = new AbortController()
    exportController.current = controller
    const chunks: Uint8Array[] = []
    let totalBytes = 0
    const zip = new Zip((error, chunk) => {
      if (error) throw error
      totalBytes += chunk.length
      if (totalBytes > 1024 * 1024 * 1024) throw new Error('The sequence exceeds available archive memory.')
      chunks.push(chunk)
    })
    try {
      const total = animation.duration * animation.fps
      for (let index = 0; index < total; index++) {
        controller.signal.throwIfAborted()
        setExportProgress(`Frame ${index + 1} / ${total}`)
        const rendered = await renderProject(projectAtFrame(project, index), controller.signal, exportSize, true, index / animation.fps)
        const blob = await new Promise<Blob | null>(resolve => rendered.canvas.toBlob(resolve, 'image/png'))
        if (!blob) throw new Error('Could not encode frame.')
        controller.signal.throwIfAborted()
        const entry = new ZipPassThrough(`frame-${String(index + 1).padStart(5, '0')}.png`)
        zip.add(entry)
        entry.push(new Uint8Array(await blob.arrayBuffer()), true)
      }
      zip.end()
      controller.signal.throwIfAborted()
      const filename = project.name.trim().replace(/[^\p{L}\p{N}]+/gu, '-').toLowerCase() || 'signal'
      download(new Blob(chunks.map(chunk => new Uint8Array(chunk)), { type: 'application/zip' }), `${filename}-frames.zip`)
      setNotice('Frame sequence exported')
    } catch (failure) {
      zip.terminate()
      setNotice(controller.signal.aborted ? 'Frame export cancelled' : failure instanceof Error ? failure.message : 'Frame export failed')
    } finally {
      exportController.current = null
      setExportProgress('')
      setExporting(false)
    }
  }

  function setKey(parameter: Track['parameter']) {
    if (!selected) return
    const key = { frame: currentFrame, value: selected[parameter] }
    setProject(current => {
      const timeline = current.animation ?? defaultAnimation
      const existing = timeline.tracks.find(track => track.effectId === selected.id && track.parameter === parameter)
      const keys = [...(existing?.keys ?? []).filter(item => item.frame !== key.frame), key].sort((a, b) => a.frame - b.frame)
      const tracks = timeline.tracks.filter(track => track !== existing)
      return { ...current, animation: { ...timeline, tracks: [...tracks, { effectId: selected.id, parameter, keys }] } }
    })
  }

  function deleteKey(parameter: Track['parameter']) {
    if (!selected) return
    setProject(current => {
      if (!current.animation) return current
      const tracks = current.animation.tracks.map(track => track.effectId === selected.id && track.parameter === parameter
        ? { ...track, keys: track.keys.filter(key => key.frame !== currentFrame) } : track).filter(track => track.keys.length)
      return { ...current, animation: { ...current.animation, tracks } }
    })
  }

  const imageSettings = project.imageSettings ?? defaultImageSettings
  const size = result ? `${result.canvas.width} × ${result.canvas.height}` : '—'
  const selectedDefinition = selected && effects[selected.type]
  const ArtIcon = selected && effectIcons[selected.type]

  return <div className="app" onClick={() => menu && setMenu(null)}>
    <input type="file" accept="image/*" ref={uploadRef} hidden onChange={onFile} />
    <input type="file" accept="video/*" ref={videoRef} hidden onChange={onFile} />
    <input type="file" accept=".glitchproj" ref={projectRef} hidden onChange={onFile} />
    <header className="topbar">
      <div className="brand"><div className="brand-mark"><Activity size={21} strokeWidth={2.2} /></div><div><h1>Signal<span>Lab</span></h1><p>IMAGE PROCESSOR</p></div></div>
      <div className="project-title"><FileImage size={14} /><span title={project.name}>{project.name}</span><div className="relative" onClick={event => event.stopPropagation()}>
        <IconButton title="Project options" onClick={() => setMenu(menu === 'project' ? null : 'project')} active={menu === 'project'}><ChevronDown size={14} /></IconButton>
        {menu === 'project' && <div className="menu project-menu">
          <button onClick={() => { videoRef.current?.click(); setMenu(null) }}><FileImage size={15} /> Open video</button>
          <button onClick={() => { projectRef.current?.click(); setMenu(null) }}><FolderOpen size={15} /> Open project</button>
          <button onClick={() => output('glitchproj')}><ArrowDownToLine size={15} /> Save project</button>
          <button onClick={() => { ++importVersion.current; fileVersion.current++; setProject(current => ({ ...current, name: 'Orbital Study', source: demoSource })); setMenu(null); setZoom(100); setView('output') }}><FileImage size={15} /> Load demo image</button>
        </div>}
      </div></div>
      <div className="top-actions">
        <IconButton title="Undo" disabled={!history.past.length} onClick={() => setHistory(undo)}>↶</IconButton>
        <IconButton title="Redo" disabled={!history.future.length} onClick={() => setHistory(redo)}>↷</IconButton>
        <button className="button outline" aria-label="Open image" onClick={() => uploadRef.current?.click()}><Upload size={15} /><span>Open image</span></button>
        <div className="relative" onClick={event => event.stopPropagation()}>
          <button className="button primary" disabled={exporting} onClick={() => setMenu(menu === 'export' ? null : 'export')} aria-expanded={menu === 'export'}><Download size={15} /> Export <ChevronDown size={13} /></button>
          {menu === 'export' && <div className="menu export-menu">
            <label className="export-setting">Long edge <select aria-label="Export resolution" value={exportSize} onChange={event => setExportSize(+event.target.value)}><option value={800}>800 px</option><option value={1600}>1600 px</option><option value={2048}>2048 px</option><option value={3840}>3840 px</option></select></label>
            <label className="export-setting">JPEG quality <input aria-label="JPEG quality" type="number" min="1" max="100" value={jpegQuality} onChange={event => setJpegQuality(Math.max(1, Math.min(100, Number(event.target.value) || 1)))} /></label>
            <button disabled={!result || rendering || !!error} onClick={() => output('jpeg')}><FileImage size={15} /> JPEG image</button>
            <button disabled={!result || rendering || !!error} onClick={() => output('png')}><FileImage size={15} /> PNG image</button>
            <button disabled={!result?.texts.size || rendering || !!error} onClick={() => output('txt')}><Type size={15} /> ASCII / Braille text</button>
            <button disabled={!result || rendering || !!error} onClick={() => void exportVideo('mp4')}><FileImage size={15} /> MP4 video</button>
            <button disabled={!result || rendering || !!error} onClick={() => void exportVideo('webm')}><FileImage size={15} /> WebM video</button>
            <button disabled={!result || rendering || !!error} onClick={() => void exportSequence()}><FileImage size={15} /> PNG sequence (ZIP)</button>
            <button onClick={() => output('glitchproj')}><ArrowDownToLine size={15} /> Project file</button>
          </div>}
        </div>
      </div>
    </header>

    <main className="workspace">
      <aside className="library">
        <section className="panel-section stack-section">
          <div className="section-heading"><span><Layers3 size={15} /> Effect stack</span><span className="counter">{String(project.effects.length).padStart(2, '0')}</span></div>
          <button className="graph-open" onClick={() => setTimelineOpen(value => !value)}>Timeline</button>
          <button className="graph-open" onClick={() => setSourceSettingsOpen(value => !value)}>Image settings</button>
          <button className="graph-open" onClick={() => { setProject(current => current.graph ? current : { ...current, graph: linearGraph(current.effects) }); setGraphOpen(true) }}>Open effect graph</button>
          <div className="effect-stack">
            {project.effects.map((effect, index) => {
              const Icon = effectIcons[effect.type]
              return <div key={effect.id} className={`stack-row ${selectedId === effect.id ? 'selected' : ''} ${!effect.enabled ? 'muted' : ''}`} style={{ '--tone': tones[effect.type] } as CSSProperties}>
                <button className="effect-select" onClick={() => { setSelectedId(effect.id); setSourceSettingsOpen(false) }} aria-pressed={selectedId === effect.id}>
                  <span className="effect-icon"><Icon size={15} /></span><span className="effect-label">{effects[effect.type].name}<small>NODE {String(index + 1).padStart(2, '0')}</small></span>
                </button>
                <IconButton title={`${effect.enabled ? 'Disable' : 'Enable'} ${effects[effect.type].name}`} onClick={() => change(effect.id, { enabled: !effect.enabled })}>{effect.enabled ? <Eye size={14} /> : <EyeOff size={14} />}</IconButton>
              </div>
            })}
            {!project.effects.length && <p className="empty-stack">Add an effect to process the source image.</p>}
          </div>
          <div className="relative" onClick={event => event.stopPropagation()}>
            <button className="add-button" onClick={() => setMenu(menu === 'add' ? null : 'add')} aria-expanded={menu === 'add'}><Plus size={16} /> Add effect</button>
            {menu === 'add' && <div className="menu add-menu">{(Object.keys(effects) as EffectType[]).map(type => {
              const Icon = effectIcons[type]
              return <button key={type} onClick={() => add(type)}><Icon size={16} /> {effects[type].name}</button>
            })}</div>}
          </div>
        </section>

        <section className="panel-section presets-section">
          <div className="section-heading"><span><Grid2X2 size={15} /> Presets</span></div>
          <button className="graph-open" onClick={() => {
            const effect = newEffect('sort')
            const mask = crypto.randomUUID()
            const blend = crypto.randomUUID()
            setProject(current => ({ ...current, effects: [effect], animation: undefined, graph: {
              nodes: [
                { id: 'source', kind: 'source', x: 30, y: 180 },
                { id: effect.id, kind: 'effect', x: 250, y: 80 },
                { id: mask, kind: 'mask', x: 250, y: 280 },
                { id: blend, kind: 'blend', x: 490, y: 160 },
                { id: 'output', kind: 'output', x: 730, y: 160 },
              ],
              edges: [
                { source: 'source', target: effect.id, input: 'image' },
                { source: 'source', target: mask, input: 'image' },
                { source: 'source', target: blend, input: 'base' },
                { source: effect.id, target: blend, input: 'over' },
                { source: mask, target: blend, input: 'mask' },
                { source: blend, target: 'output', input: 'image' },
              ],
            } }))
            setSelectedId(effect.id)
            setPreset('')
            setView('output')
          }}>Masked Pixel Sort</button>
          <div className="preset-grid">{presets.map(entry => <button key={entry.name} className={`preset ${entry.name === preset ? 'selected' : ''}`} onClick={() => usePreset(entry)} aria-pressed={entry.name === preset}>
            <span className="preset-art" style={{ '--tone': entry.tone } as CSSProperties}>{entry.sample}</span><span>{entry.name}</span>
          </button>)}</div>
        </section>
        <div className="library-bottom"><button className="demo-card" onClick={() => uploadRef.current?.click()}><span className="demo-thumb" style={{ backgroundImage: `url("${project.source === demoSource ? demoSource : ''}")` }}>{project.source !== demoSource && <FileImage size={17} />}</span><span><strong>Source image</strong><small>{project.source === demoSource ? 'NASA · STS-41B' : project.name}</small></span><ChevronRight size={14} /></button></div>
      </aside>

      <section className="viewport" aria-label="Image preview" onDragOver={event => { event.preventDefault(); setDragging(true) }} onDragLeave={event => { if (!event.currentTarget.contains(event.relatedTarget as Node)) setDragging(false) }} onDrop={event => { event.preventDefault(); setDragging(false); void importFile(event.dataTransfer.files[0]) }}>
        <div className="viewport-header"><div className="preview-label"><span className="live-dot" /> Live preview</div><div className="segmented">
          <button className={view === 'source' ? 'active' : ''} onClick={() => setView('source')}>Original</button>
          <button className={view === 'output' ? 'active' : ''} onClick={() => setView('output')}>Output</button>
          <button className={view === 'compare' ? 'active' : ''} title="Compare original and output" aria-label="Compare original and output" onClick={() => setView(view === 'compare' ? 'output' : 'compare')}><Split size={15} /></button>
        </div></div>
        <div className="canvas-area">
          <span className="ruler-label ruler-top">X + Y</span>
          <div className="art-clip" onPointerDown={event => {
            if (view === 'compare' || zoom <= 100) return
            event.currentTarget.setPointerCapture(event.pointerId)
            panStart.current = { x: event.clientX, y: event.clientY, originX: pan.x, originY: pan.y }
          }} onPointerMove={event => {
            if (!panStart.current) return
            setPan({ x: panStart.current.originX + event.clientX - panStart.current.x, y: panStart.current.originY + event.clientY - panStart.current.y })
          }} onPointerUp={() => { panStart.current = null }} onPointerCancel={() => { panStart.current = null }}>
            <div className="art-wrap" style={{ '--ratio': result ? result.canvas.width / result.canvas.height : 1, '--scale': zoom / 100, '--pan-x': `${pan.x}px`, '--pan-y': `${pan.y}px` } as CSSProperties}>
              <div className="art-frame">
                <canvas ref={canvasRef} aria-label="Processed image" />
                <div className="original original-frame" hidden={view === 'output'} style={{ clipPath: view === 'compare' ? `inset(0 ${100 - split}% 0 0)` : undefined }}>{project.source.startsWith('data:video/') ? <video ref={originalVideoRef} muted playsInline src={project.source} onLoadedData={event => { event.currentTarget.currentTime = Math.min(currentFrame / animation.fps, Math.max(0, event.currentTarget.duration - .001)) }} style={{ position: 'absolute', maxWidth: 'none', width: `${10000 / (100 - imageSettings.cropLeft - imageSettings.cropRight)}%`, height: `${10000 / (100 - imageSettings.cropTop - imageSettings.cropBottom)}%`, left: `${-100 * imageSettings.cropLeft / (100 - imageSettings.cropLeft - imageSettings.cropRight)}%`, top: `${-100 * imageSettings.cropTop / (100 - imageSettings.cropTop - imageSettings.cropBottom)}%` }} /> : <img alt="Original image" src={project.source} style={{ position: 'absolute', maxWidth: 'none', width: `${10000 / (100 - imageSettings.cropLeft - imageSettings.cropRight)}%`, height: `${10000 / (100 - imageSettings.cropTop - imageSettings.cropBottom)}%`, left: `${-100 * imageSettings.cropLeft / (100 - imageSettings.cropLeft - imageSettings.cropRight)}%`, top: `${-100 * imageSettings.cropTop / (100 - imageSettings.cropTop - imageSettings.cropBottom)}%` }} />}</div>
                {view === 'compare' && <><div className="compare-line" style={{ left: `${split}%` }} /><input className="compare-slider" type="range" aria-label="Comparison split" value={split} onChange={event => setSplit(+event.target.value)} /></>}
              </div>
              <i className="corner tl" /><i className="corner tr" /><i className="corner bl" /><i className="corner br" />
            </div>
          </div>
          <span className="ruler-label ruler-bottom">{size} PX</span>
          {error && <div className="canvas-message" role="alert">{error}</div>}
          {dragging && <div className="drop-layer"><ImagePlus size={32} /> Drop your image here</div>}
        </div>
        <div className="viewport-footer"><div className="render-state"><span className={rendering || error ? 'busy-dot' : 'idle-dot'} /> {rendering ? 'Rendering' : error ? 'Render unavailable' : 'Preview ready'}</div><div className="zoom-tools">
          <IconButton title="Zoom out" disabled={zoom <= 50} onClick={() => setZoom(value => Math.max(50, value - 25))}><Minus size={16} /></IconButton><span>{zoom}%</span>
          <IconButton title="Zoom in" disabled={zoom >= 200} onClick={() => setZoom(value => Math.min(200, value + 25))}><Plus size={16} /></IconButton>
          <span className="zoom-divider" /><IconButton title="Fit to view" onClick={() => { setZoom(100); setPan({ x: 0, y: 0 }) }}><Maximize size={14} /></IconButton>
        </div><span className="preview-size">{size}</span></div>
      </section>

      <aside className="inspector">
        <div className="inspector-heading section-heading"><span><SlidersHorizontal size={15} /> Inspector</span><Ellipsis size={17} /></div>
        {sourceSettingsOpen ? <div className="inspector-controls">
          <h3>Image settings</h3>
          {(['brightness', 'contrast', 'cropLeft', 'cropTop', 'cropRight', 'cropBottom'] as const).map(key => {
            const names = { brightness: 'Brightness', contrast: 'Contrast', cropLeft: 'Crop left', cropTop: 'Crop top', cropRight: 'Crop right', cropBottom: 'Crop bottom' }
            const value = (project.imageSettings ?? defaultImageSettings)[key]
            const tone = key === 'brightness' || key === 'contrast'
            return <Slider key={key} name={names[key]} value={value} max={tone ? 200 : 45} onChange={(next, grouped) => setProject(current => ({ ...current, imageSettings: { ...defaultImageSettings, ...current.imageSettings, [key]: next } }), grouped)} />
          })}
          <button className="add-button" onClick={() => setProject(current => ({ ...current, imageSettings: { ...defaultImageSettings } }))}>Reset image</button>
        </div> : selected && selectedDefinition && ArtIcon ? <>
          <div className="inspector-intro">
            <div className="inspector-type" style={{ '--tone': tones[selected.type] } as CSSProperties}><ArtIcon size={21} /></div>
            <div className="node-tag">NODE {String(selectedIndex + 1).padStart(2, '0')} / {shortNames[selected.type]}</div>
            <h2>{selectedDefinition.name}</h2><p>{selectedDefinition.description}</p>
          </div>
          <div className="inspector-controls">
            <h3>Parameters</h3>
            <Slider name={selectedDefinition.control} value={selected.amount} onChange={(amount, grouped) => change(selected.id, { amount }, grouped)} />
            <Slider name={selectedDefinition.secondary} value={selected.secondary} unit={selected.type === 'rgb' ? '°' : '%'} onChange={(secondary, grouped) => change(selected.id, { secondary }, grouped)} />
            {(selected.type === 'ascii' || selected.type === 'braille') && <>
              <Slider name="Cell proportion" min={30} value={selected.cellAspect ?? 59} onChange={(cellAspect, grouped) => change(selected.id, { cellAspect: Math.max(30, cellAspect) }, grouped)} />
              <label className="field">Background color<span className="color-control"><input aria-label="Background color" type="color" value={selected.background ?? '#070e10'} onChange={event => change(selected.id, { background: event.target.value })} /><span>{(selected.background ?? '#070e10').toUpperCase()}</span></span></label>
            </>}
            {selected.type === 'ascii' && <label className="field">Character ramp<select value={glyphSets.some(set => set.value === selected.glyphs) ? selected.glyphs : 'custom'} onChange={event => change(selected.id, { glyphs: event.target.value === 'custom' ? standardCustom : event.target.value })}>
              {glyphSets.map(set => <option key={set.label} value={set.value}>{set.label}</option>)}<option value="custom">Custom</option>
            </select></label>}
            {selected.type === 'ascii' && <label className="field">Glyphs<input className="glyphs" value={selected.glyphs} maxLength={180} onChange={event => change(selected.id, { glyphs: event.target.value })} /></label>}
            {selectedDefinition.modes.length > 1 && <label className="field">{selected.type === 'sort' ? 'Direction' : 'Color mode'}<select value={selected.mode} onChange={event => change(selected.id, { mode: event.target.value })}>{selectedDefinition.modes.map(mode => <option key={mode}>{mode}</option>)}</select></label>}
            {(selected.type === 'dither' || selected.type === 'halftone' || ((selected.type === 'ascii' || selected.type === 'braille') && selected.mode === 'Monochrome')) && <label className="field">Ink color<span className="color-control"><input type="color" value={selected.color} onChange={event => change(selected.id, { color: event.target.value })} /><span>{selected.color.toUpperCase()}</span></span></label>}
          </div>
          <div className="node-actions">
            <IconButton title="Move effect up" disabled={!!project.graph || selectedIndex <= 0} onClick={() => move(-1)}><ArrowUp size={iconSize} /></IconButton>
            <IconButton title="Move effect down" disabled={!!project.graph || selectedIndex >= project.effects.length - 1} onClick={() => move(1)}><ArrowDown size={iconSize} /></IconButton>
            <button className="reset-button" onClick={() => change(selected.id, newEffect(selected.type, { id: selected.id, enabled: selected.enabled }))}>Reset</button>
            <IconButton title="Remove effect" onClick={remove}><Trash2 size={15} /></IconButton>
          </div>
        </> : <p className="inspector-empty">Select an effect to edit its parameters.</p>}
      </aside>
    </main>
    {timelineOpen && <section className="timeline" aria-label="Timeline">
      <div className="timeline-header">
        <strong>Timeline</strong>
        <button onClick={() => setPlaying(value => !value)}>{playing ? 'Pause' : 'Play'}</button>
        <button onClick={() => { setPlaying(false); setFrame(0) }}>Start</button>
        <label>Duration <input aria-label="Duration" type="number" min="1" max="30" value={animation.duration} onChange={event => {
          const duration = Math.max(1, Math.min(30, Math.trunc(Number(event.target.value)) || 1))
          setProject(current => {
            const timeline = current.animation ?? defaultAnimation
            const tracks = timeline.tracks.map(track => ({ ...track, keys: track.keys.filter(key => key.frame <= duration * timeline.fps) })).filter(track => track.keys.length)
            return { ...current, animation: { ...timeline, duration, tracks } }
          })
        }} /> s</label>
        <label>FPS <select aria-label="FPS" value={animation.fps} onChange={event => {
          const fps = Number(event.target.value)
          setProject(current => {
            const timeline = current.animation ?? defaultAnimation
            const tracks = timeline.tracks.map(track => ({ ...track, keys: track.keys.map(key => ({ ...key, frame: Math.round(key.frame * fps / timeline.fps) })).filter((key, index, list) => index === list.findIndex(item => item.frame === key.frame)) }))
            return { ...current, animation: { ...timeline, fps, tracks } }
          })
          setFrame(value => Math.round(value * fps / animation.fps))
        }}>{![12, 24, 30, 60].includes(animation.fps) && <option value={animation.fps}>{animation.fps}</option>}<option value="12">12</option><option value="24">24</option><option value="30">30</option><option value="60">60</option></select></label>
        <button onClick={() => { setPlaying(false); setTimelineOpen(false) }}>Close</button>
      </div>
      <div className="timeline-track">
        <input aria-label="Playhead" type="range" min="0" max={animation.duration * animation.fps} value={currentFrame} onChange={event => { setPlaying(false); setFrame(Number(event.target.value)) }} />
        <output>{(currentFrame / animation.fps).toFixed(2)} / {animation.duration.toFixed(2)} s</output>
      </div>
      {selected && <div className="timeline-keys"><span>{effects[selected.type].name}</span>{(['amount', 'secondary'] as const).map(parameter => {
        const track = animation.tracks.find(item => item.effectId === selected.id && item.parameter === parameter)
        const hasKey = track?.keys.some(key => key.frame === currentFrame)
        return <span key={parameter}>{parameter === 'amount' ? effects[selected.type].control : effects[selected.type].secondary}
          <button onClick={() => setKey(parameter)}>Set key</button>
          <button disabled={!hasKey} onClick={() => deleteKey(parameter)}>Delete key</button>
          <small>{track?.keys.length ?? 0} keys</small>
        </span>
      })}</div>}
    </section>}
    {exportProgress && <div className="toast" role="status">{exportProgress}<button onClick={() => exportController.current?.abort()}>Cancel</button></div>}
    <footer className="statusbar"><span><Radio size={13} /> {saveState}</span><span className="status-engine"><Code2 size={14} /> WEBGL2 / CANVAS</span><button onClick={() => setNotice('Open or paste an image. Apply a preset, or add and reorder effects. Export your image, ASCII text, or project.')}><CircleHelp size={13} /> Quick help</button></footer>
    {graphOpen && project.graph && <GraphEditor graph={project.graph} effects={project.effects} onChange={(graph, grouped) => setProject(current => ({ ...current, graph }), grouped)} onSelect={id => { if (project.effects.some(effect => effect.id === id)) { setSelectedId(id); setSourceSettingsOpen(false); setGraphOpen(false) } }} onClose={() => setGraphOpen(false)} />}
    {notice && <div className="toast" role="status">{notice}<IconButton title="Dismiss message" onClick={() => setNotice('')}><X size={15} /></IconButton></div>}
  </div>
}

const standardCustom = ' .-:=+*#%@'
createRoot(document.getElementById('root')!).render(<App />)
