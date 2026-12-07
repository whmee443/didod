import type { Project } from './model'

export type Keyframe = { frame: number; value: number }
export type Track = { effectId: string; parameter: 'amount' | 'secondary'; keys: Keyframe[] }
export type Animation = { duration: number; fps: number; tracks: Track[] }

export const defaultAnimation: Animation = { duration: 5, fps: 30, tracks: [] }

export function interpolate(keys: Keyframe[], frame: number) {
  if (frame <= keys[0].frame) return keys[0].value
  for (let index = 1; index < keys.length; index++) {
    const next = keys[index]
    const previous = keys[index - 1]
    if (frame <= next.frame) {
      const progress = (frame - previous.frame) / (next.frame - previous.frame)
      return previous.value + (next.value - previous.value) * progress
    }
  }
  return keys[keys.length - 1].value
}

export function validateAnimation(value: unknown, effectIds: string[]): value is Animation {
  if (!value || typeof value !== 'object') return false
  const animation = value as Animation
  if (!Number.isInteger(animation.fps) || animation.fps < 1 || animation.fps > 60 ||
      !Number.isInteger(animation.duration) || animation.duration < 1 || animation.duration > 30 ||
      !Array.isArray(animation.tracks) || animation.tracks.length > 48) return false
  const trackIds = new Set<string>()
  return animation.tracks.every(track => {
    if (!track || !effectIds.includes(track.effectId) || !['amount', 'secondary'].includes(track.parameter) ||
        !Array.isArray(track.keys) || track.keys.length === 0 || track.keys.length > animation.duration * animation.fps + 1) return false
    const id = track.effectId + ':' + track.parameter
    if (trackIds.has(id)) return false
    trackIds.add(id)
    let last = -1
    return track.keys.every(key => {
      if (!key || !Number.isInteger(key.frame) || key.frame <= last || key.frame > animation.duration * animation.fps ||
          !Number.isFinite(key.value) || key.value < 0 || key.value > 100) return false
      last = key.frame
      return true
    })
  })
}

export function projectAtFrame(project: Project, frame: number): Project {
  if (!project.animation?.tracks.length) return project
  const values = new Map<string, Partial<Record<Track['parameter'], number>>>()
  for (const track of project.animation.tracks) {
    const entry = values.get(track.effectId) ?? {}
    entry[track.parameter] = interpolate(track.keys, frame)
    values.set(track.effectId, entry)
  }
  return { ...project, effects: project.effects.map(effect => ({ ...effect, ...values.get(effect.id) })) }
}
