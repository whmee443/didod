import type { Effect } from './model'

const nodeKinds = ['source', 'output', 'effect', 'blend', 'mask', 'gradient', 'noise', 'grid', 'transform', 'displacement'] as const
export type GraphNode = {
  id: string
  kind: typeof nodeKinds[number]
  x: number
  y: number
  color?: string
  color2?: string
  scale?: number
  seed?: number
  opacity?: number
  blendMode?: 'normal' | 'multiply' | 'screen' | 'difference'
  threshold?: number
  shiftX?: number
  shiftY?: number
  rotation?: number
  zoom?: number
}
export type GraphEdge = { source: string; target: string; input: 'image' | 'base' | 'over' | 'mask' | 'map' }
export type Graph = { nodes: GraphNode[]; edges: GraphEdge[] }

export function nodeInputs(kind: GraphNode['kind']): GraphEdge['input'][] {
  switch (kind) {
    case 'source':
    case 'gradient':
    case 'noise':
    case 'grid':
      return []
    case 'blend':
      return ['base', 'over', 'mask']
    case 'displacement':
      return ['image', 'map']
    default:
      return ['image']
  }
}

export function linearGraph(effects: Effect[]): Graph {
  const nodes: GraphNode[] = [
    { id: 'source', kind: 'source', x: 30, y: 120 },
    ...effects.map((effect, index): GraphNode => ({ id: effect.id, kind: 'effect', x: 230 + index * 190, y: 120 })),
    { id: 'output', kind: 'output', x: 230 + effects.length * 190, y: 120 },
  ]
  return { nodes, edges: nodes.slice(1).map((node, index) => ({ source: nodes[index].id, target: node.id, input: 'image' })) }
}

export function connectGraph(graph: Graph, edge: GraphEdge): Graph | null {
  const source = graph.nodes.find(node => node.id === edge.source)
  const target = graph.nodes.find(node => node.id === edge.target)
  if (!source || !target || source.kind === 'output' || source.id === target.id) return null
  if (!nodeInputs(target.kind).includes(edge.input) || (source.kind === 'mask') !== (edge.input === 'mask')) return null
  if (graph.edges.some(existing => existing.target === edge.target && existing.input === edge.input)) return null
  const pending = [edge.target]
  const visited = new Set<string>()
  while (pending.length) {
    const id = pending.pop()!
    if (id === edge.source) return null
    if (visited.has(id)) continue
    visited.add(id)
    pending.push(...graph.edges.filter(existing => existing.source === id).map(existing => existing.target))
  }
  return { ...graph, edges: [...graph.edges, edge] }
}

function outsideRange(value: number | undefined, min: number, max: number) {
  return value !== undefined && (!Number.isFinite(value) || value < min || value > max)
}

export function validateGraph(graph: unknown, effects: Effect[]): graph is Graph {
  if (!graph || typeof graph !== 'object') return false
  const candidate = graph as Graph
  if (!Array.isArray(candidate.nodes) || !Array.isArray(candidate.edges) || candidate.nodes.length > 50 || candidate.edges.length > 100) return false
  if (candidate.nodes.some(node => !node || typeof node.id !== 'string' || !nodeKinds.includes(node.kind) || !Number.isFinite(node.x) || !Number.isFinite(node.y))) return false
  if (candidate.nodes.some(node =>
    (node.color !== undefined && !/^#[a-f\d]{6}$/i.test(node.color)) ||
    (node.color2 !== undefined && !/^#[a-f\d]{6}$/i.test(node.color2)) ||
    (node.scale !== undefined && (!Number.isFinite(node.scale) || node.scale < 1 || node.scale > 100)) ||
    (node.seed !== undefined && (!Number.isInteger(node.seed) || node.seed < 0 || node.seed > 99999)) ||
    (node.opacity !== undefined && (!Number.isFinite(node.opacity) || node.opacity < 0 || node.opacity > 100)) ||
    (node.threshold !== undefined && (!Number.isFinite(node.threshold) || node.threshold < 0 || node.threshold > 100)) ||
    outsideRange(node.shiftX, -100, 100) || outsideRange(node.shiftY, -100, 100) ||
    outsideRange(node.rotation, -180, 180) || outsideRange(node.zoom, 10, 300) ||
    (node.blendMode !== undefined && !['normal', 'multiply', 'screen', 'difference'].includes(node.blendMode))
  )) return false
  if (new Set(candidate.nodes.map(node => node.id)).size !== candidate.nodes.length) return false
  if (candidate.nodes.filter(node => node.kind === 'source' && node.id === 'source').length !== 1 || candidate.nodes.filter(node => node.kind === 'output' && node.id === 'output').length !== 1) return false
  if (candidate.nodes.filter(node => node.kind === 'source' || node.kind === 'output').length !== 2) return false
  if (candidate.nodes.filter(node => node.kind === 'effect').some(node => !effects.some(effect => effect.id === node.id)) || effects.some(effect => !candidate.nodes.some(node => node.kind === 'effect' && node.id === effect.id))) return false
  let valid: Graph = { nodes: candidate.nodes, edges: [] }
  for (const edge of candidate.edges) {
    const next = edge && connectGraph(valid, edge)
    if (!next) return false
    valid = next
  }
  return true
}
