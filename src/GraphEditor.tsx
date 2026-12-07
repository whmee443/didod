import { useEffect, useMemo, useRef } from 'react'
import { Background, Controls, Handle, Position, ReactFlow, useNodesState, type Connection, type Edge, type Node, type NodeProps } from '@xyflow/react'
import '@xyflow/react/dist/style.css'
import { connectGraph, nodeInputs, type Graph, type GraphEdge, type GraphNode } from './graph'
import { effects, type Effect } from './model'

type GraphData = { label: string; node: GraphNode; onSelect: () => void; update: (values: Partial<GraphNode>, grouped?: boolean) => void }
type FlowNode = Node<GraphData>
function GraphRange({ label, min, max, value, unit = '', onChange }: {
  label: string
  min: number
  max: number
  value: number
  unit?: string
  onChange: (value: number, grouped: boolean) => void
}) {
  const changing = useRef(false)
  const finish = () => { changing.current = false }
  return <label>
    {label}
    <input type="range" aria-label={label} min={min} max={max} value={value}
      onPointerDown={finish} onPointerUp={finish} onPointerCancel={finish} onKeyUp={finish} onBlur={finish}
      onChange={event => {
        onChange(event.currentTarget.valueAsNumber, changing.current)
        changing.current = true
      }} />
    <output>{value}{unit}</output>
  </label>
}

const addableNodes = {
  gradient: 'Gradient', noise: 'Noise', grid: 'Grid', mask: 'Mask',
  blend: 'Blend', transform: 'Transform', displacement: 'Displacement',
}
type AddableNode = keyof typeof addableNodes
const nodeLabels = { ...addableNodes, source: 'Image', output: 'Output', mask: 'Luminance mask' }
function EditorNode({ data }: NodeProps<FlowNode>) {
  const { node, update } = data
  const inputs = nodeInputs(node.kind)
  return <div className="graph-node" onClick={data.onSelect}>
    <strong>{data.label}</strong>
    {inputs.map((input, index) => <div className="graph-port" key={input}>
      <Handle type="target" position={Position.Left} id={input} style={{ top: 44 + index * 24 }} />{input}
    </div>)}
    {node.kind !== 'output' && <Handle type="source" position={Position.Right} />}
    <div className="nodrag graph-settings" onClick={event => event.stopPropagation()}>
      {(node.kind === 'gradient' || node.kind === 'grid') && <label>Color <input aria-label="Color" type="color" value={node.color ?? '#81f0d7'} onChange={event => update({ color: event.target.value })} /></label>}
      {node.kind === 'gradient' && <label>Background <input aria-label="Background" type="color" value={node.color2 ?? '#101720'} onChange={event => update({ color2: event.target.value })} /></label>}
      {(node.kind === 'grid' || node.kind === 'noise') && <GraphRange label="Scale" min={1} max={100} value={node.scale ?? 30} onChange={(scale, grouped) => update({ scale }, grouped)} />}
      {node.kind === 'noise' && <label>Seed <input aria-label="Seed" type="number" min="0" max="99999" value={node.seed ?? 1} onChange={event => update({ seed: Math.max(0, Math.min(99999, Math.trunc(event.target.valueAsNumber) || 0)) })} /></label>}
      {node.kind === 'blend' && <><label>Mode <select aria-label="Blend mode" value={node.blendMode ?? 'normal'} onChange={event => update({ blendMode: event.target.value as GraphNode['blendMode'] })}><option value="normal">Normal</option><option value="multiply">Multiply</option><option value="screen">Screen</option><option value="difference">Difference</option></select></label><GraphRange label="Opacity" min={0} max={100} value={node.opacity ?? 100} unit="%" onChange={(opacity, grouped) => update({ opacity }, grouped)} /></>}
      {node.kind === 'mask' && <GraphRange label="Mask threshold" min={0} max={100} value={node.threshold ?? 0} unit="%" onChange={(threshold, grouped) => update({ threshold }, grouped)} />}
      {(node.kind === 'transform' || node.kind === 'displacement') && <>
        <GraphRange label="Shift X" min={-100} max={100} value={node.shiftX ?? (node.kind === 'displacement' ? 8 : 0)} unit="%" onChange={(shiftX, grouped) => update({ shiftX }, grouped)} />
        <GraphRange label="Shift Y" min={-100} max={100} value={node.shiftY ?? 0} unit="%" onChange={(shiftY, grouped) => update({ shiftY }, grouped)} />
      </>}
      {node.kind === 'transform' && <>
        <GraphRange label="Rotation" min={-180} max={180} value={node.rotation ?? 0} unit="°" onChange={(rotation, grouped) => update({ rotation }, grouped)} />
        <GraphRange label="Zoom" min={10} max={300} value={node.zoom ?? 100} unit="%" onChange={(zoom, grouped) => update({ zoom }, grouped)} />
      </>}
    </div>
  </div>
}
const nodeTypes = { editor: EditorNode }
export function GraphEditor({ graph, effects: stack, onChange, onSelect, onClose }: { graph: Graph; effects: Effect[]; onChange: (graph: Graph, grouped?: boolean) => void; onSelect: (id: string) => void; onClose: () => void }) {
  const mappedNodes: FlowNode[] = useMemo(() => graph.nodes.map(node => ({ id: node.id, type: 'editor', deletable: Object.hasOwn(addableNodes, node.kind), position: { x: node.x, y: node.y }, data: { node, label: node.kind === 'effect' ? effects[stack.find(effect => effect.id === node.id)!.type].name : nodeLabels[node.kind], onSelect: () => onSelect(node.id), update: (values, grouped) => onChange({ ...graph, nodes: graph.nodes.map(item => item.id === node.id ? { ...item, ...values } : item) }, grouped) } })), [graph, stack, onSelect, onChange])
  const [nodes, setNodes, onNodesChange] = useNodesState(mappedNodes)
  useEffect(() => setNodes(mappedNodes), [mappedNodes, setNodes])
  const edges: Edge[] = graph.edges.map(edge => ({ id: `${edge.source}:${edge.target}:${edge.input}`, source: edge.source, target: edge.target, targetHandle: edge.input }))
  function connect(connection: Connection) {
    const next = connectGraph(graph, { source: connection.source, target: connection.target, input: connection.targetHandle as GraphEdge['input'] })
    if (next) onChange(next)
  }
  function add(kind: AddableNode) {
    if (graph.nodes.length >= 50) return
    onChange({ ...graph, nodes: [...graph.nodes, { id: crypto.randomUUID(), kind, x: 250 + (graph.nodes.length % 3) * 190, y: 300 + Math.floor(graph.nodes.length / 3) * 120 }] })
  }
  return <div className="graph-overlay" role="dialog" aria-label="Effect graph">
    <div className="graph-toolbar"><strong>Effect graph</strong><span>Connect a mask to Blend or an image to Displacement’s map input.</span>{(Object.keys(addableNodes) as AddableNode[]).map(kind => <button key={kind} disabled={graph.nodes.length >= 50} onClick={() => add(kind)}>+ {addableNodes[kind]}</button>)}<button onClick={onClose}>Done</button></div>
    <div className="graph-canvas"><ReactFlow nodes={nodes} edges={edges} nodeTypes={nodeTypes} onNodesChange={onNodesChange} onConnect={connect} fitView onNodeDragStop={(_, node) => onChange({ ...graph, nodes: graph.nodes.map(item => item.id === node.id ? { ...item, x: node.position.x, y: node.position.y } : item) })} onDelete={({ nodes: removedNodes, edges: removedEdges }) => {
      const ids = new Set(removedNodes.map(node => node.id))
      onChange({ nodes: graph.nodes.filter(node => !ids.has(node.id)), edges: graph.edges.filter(edge => !ids.has(edge.source) && !ids.has(edge.target) && !removedEdges.some(item => item.source === edge.source && item.target === edge.target && item.targetHandle === edge.input)) })
    }} deleteKeyCode={['Backspace', 'Delete']}>
      <Background /><Controls />
    </ReactFlow></div>
    <div className="graph-help">Select an edge or procedural node and press Delete. Select an effect to edit its parameters.</div>
  </div>
}
