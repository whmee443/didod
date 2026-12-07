import { describe, expect, it } from 'vitest'
import { linearGraph, validateGraph, connectGraph } from './graph'
import { newEffect } from './model'

describe('effect graph', () => {
  it('migrates a linear stack into a connected graph', () => {
    const stack = [newEffect('ascii'), newEffect('rgb')]
    const graph = linearGraph(stack)
    expect(validateGraph(graph, stack)).toBe(true)
    expect(graph.edges.map(edge => [edge.source, edge.target])).toEqual([['source', stack[0].id], [stack[0].id, stack[1].id], [stack[1].id, 'output']])
  })
  it('accepts a branch and rejects cycles and duplicate input connections', () => {
    const stack = [newEffect('ascii')]
    const graph = linearGraph(stack)
    graph.nodes.push({ id: 'blend', kind: 'blend', x: 400, y: 200 })
    const branched = connectGraph(graph, { source: 'source', target: 'blend', input: 'base' })
    expect(branched).not.toBeNull()
    const composed = connectGraph(branched!, { source: stack[0].id, target: 'blend', input: 'over' })
    expect(composed).not.toBeNull()
    expect(connectGraph(composed!, { source: 'blend', target: stack[0].id, input: 'image' })).toBeNull()
    expect(connectGraph(composed!, { source: 'source', target: 'blend', input: 'base' })).toBeNull()
  })
  it('connects a procedural gradient as an image source', () => {
    const graph = linearGraph([])
    graph.nodes.push({ id: 'gradient', kind: 'gradient', x: 30, y: 300 })
    graph.edges = []
    expect(connectGraph(graph, { source: 'gradient', target: 'output', input: 'image' })).not.toBeNull()
  })
  it('rejects broken references and incompatible mask ports', () => {
    const graph = linearGraph([])
    graph.nodes.push({ id: 'mask', kind: 'mask', x: 200, y: 200 })
    expect(connectGraph(graph, { source: 'mask', target: 'output', input: 'image' })).toBeNull()
    graph.edges.push({ source: 'missing', target: 'mask', input: 'image' })
    expect(validateGraph(graph, [])).toBe(false)
  })
})

describe('graph node settings', () => {
  it('accepts supported procedural and composition settings', () => {
    const graph = linearGraph([])
    graph.nodes.push({ id: 'noise', kind: 'noise', x: 0, y: 0, seed: 12, scale: 30 })
    graph.nodes.push({ id: 'grid', kind: 'grid', x: 0, y: 0, scale: 20, color: '#ffffff' })
    graph.nodes.push({ id: 'blend', kind: 'blend', x: 0, y: 0, opacity: 40, blendMode: 'screen' })
    expect(validateGraph(graph, [])).toBe(true)
  })
  it('rejects invalid settings on imported nodes', () => {
    const graph = linearGraph([])
    graph.nodes.push({ id: 'blend', kind: 'blend', x: 0, y: 0, opacity: 101 })
    expect(validateGraph(graph, [])).toBe(false)
  })
})

describe('transform and displacement', () => {
  it('accepts a source image and a separate displacement map', () => {
    const graph = linearGraph([])
    graph.nodes.push(
      { id: 'warp', kind: 'displacement', x: 0, y: 0, shiftX: 20 },
      { id: 'noise', kind: 'noise', x: 0, y: 0 },
    )
    const withImage = connectGraph(graph, { source: 'source', target: 'warp', input: 'image' })
    expect(withImage).not.toBeNull()
    const withMap = connectGraph(withImage!, { source: 'noise', target: 'warp', input: 'map' })
    expect(validateGraph(withMap, [])).toBe(true)
    expect(connectGraph(withMap!, { source: 'noise', target: 'output', input: 'map' })).toBeNull()
  })

  it('validates transform parameters when loading a graph', () => {
    const graph = linearGraph([])
    graph.nodes.push({ id: 'transform', kind: 'transform', x: 0, y: 0, shiftX: -50, rotation: 90, zoom: 150 })
    expect(validateGraph(graph, [])).toBe(true)
    expect(validateGraph({ ...graph, nodes: graph.nodes.map(node => ({ ...node, zoom: 0 })) }, [])).toBe(false)
  })
})
