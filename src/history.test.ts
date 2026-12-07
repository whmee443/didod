import { describe, expect, it } from 'vitest'
import { commit, undo, redo } from './history'

describe('project history', () => {
  it('restores previous changes and discards redo after a new edit', () => {
    let state = { past: [] as number[], present: 1, future: [] as number[] }
    state = commit(state, 2)
    state = commit(state, 3)
    state = undo(state)
    expect(state.present).toBe(2)
    expect(redo(state).present).toBe(3)
    state = commit(state, 4)
    expect(redo(state).present).toBe(4)
  })
})

it('groups repeated changes from one gesture into a single undo step', () => {
  let state = { past: [] as number[], present: 1, future: [] as number[] }
  state = commit(state, 2)
  state = commit(state, 3, true)
  state = commit(state, 4, true)
  expect(undo(state).present).toBe(1)
})
