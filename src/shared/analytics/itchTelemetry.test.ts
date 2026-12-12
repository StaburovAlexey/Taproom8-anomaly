import { afterEach, describe, expect, it, vi } from 'vitest'
import { gameEventBus } from '@/shared/events'
import { startItchTelemetry } from './itchTelemetry'

afterEach(()=>{vi.unstubAllEnvs();vi.unstubAllGlobals()})

describe('itch telemetry',()=>{
  it('does not access tracking storage or send anything when disabled',()=>{
    vi.stubEnv('VITE_TAPROOM_EVENTS_URL','')
    const getItem=vi.fn(), fetch=vi.fn()
    vi.stubGlobal('localStorage',{getItem})
    vi.stubGlobal('fetch',fetch)
    const stop=startItchTelemetry()
    gameEventBus.emit('platform:ready',undefined)
    stop()
    expect(getItem).not.toHaveBeenCalled()
    expect(fetch).not.toHaveBeenCalled()
  })

  it('keeps the player ID but creates a new attempt on a wrong door reset',()=>{
    vi.stubEnv('VITE_TAPROOM_EVENTS_URL','https://stats.example/api/events')
    vi.stubEnv('VITE_TAPROOM_BUILD','test-build')
    const playerId=crypto.randomUUID()
    vi.stubGlobal('localStorage',{getItem:()=>playerId})
    vi.stubGlobal('window',{matchMedia:()=>({matches:true})})
    const fetch=vi.fn(async (_url:string,_init:RequestInit)=>({ok:true}))
    vi.stubGlobal('fetch',fetch)
    const stop=startItchTelemetry()
    try {
      gameEventBus.emit('platform:ready',undefined)
      gameEventBus.emit('session:start-requested',{mistakeChances:0,speedMultiplier:1})
      const start={level:0,difficulty:'None',anomalyId:null,anomalyTargetObjectId:null,hasAnomaly:false} as const
      gameEventBus.emit('round:started',start)
      gameEventBus.emit('round:resolved',{correct:false,selectedAnswer:true,mistakeProtected:false,remainingMistakeChances:0,nextLevel:0,completed:false})
      gameEventBus.emit('round:started',start)
      const events=fetch.mock.calls.map(([,init])=>JSON.parse(String(init.body)))
      expect(events.map(e=>e.kind)).toEqual(['ready','run_started','round_shown','round_answered','run_started','round_shown'])
      expect(events.every(e=>e.playerId===playerId&&e.device==='touch')).toBe(true)
      expect(events[3].roundId).toBe(events[2].roundId)
      expect(events[3].runId).toBe(events[1].runId)
      expect(events[4].runId).not.toBe(events[1].runId)
      expect(events[4].sessionId).toBe(events[1].sessionId)
    } finally {stop()}
  })
})
