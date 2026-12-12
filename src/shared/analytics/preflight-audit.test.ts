import { expect,it,vi } from 'vitest'
import { gameEventBus as bus } from '@/shared/events'
import { startItchTelemetry } from './itchTelemetry'

it('counts active time across background and resets on the next attempt',()=>{
  vi.stubEnv('VITE_TAPROOM_EVENTS_URL','https://test.invalid/api/events')
  vi.stubGlobal('localStorage',{getItem:()=>null,setItem:()=>{}})
  vi.stubGlobal('window',{matchMedia:()=>({matches:true})})
  let now=0
  vi.spyOn(performance,'now').mockImplementation(()=>now)
  const fetch=vi.fn(async (_url:URL, _init:RequestInit)=>({ok:true}))
  vi.stubGlobal('fetch',fetch)
  const stop=startItchTelemetry()
  try {
    const start={level:0,difficulty:'None',anomalyId:null,anomalyTargetObjectId:null,hasAnomaly:false} as const
    bus.emit('session:start-requested',{mistakeChances:0,speedMultiplier:1})
    bus.emit('gameplay:activity-changed',{active:true})
    bus.emit('round:started',start)
    now=2000
    bus.emit('platform:pause-state-changed',{paused:true})
    now=22000
    bus.emit('platform:pause-state-changed',{paused:false})
    now=23000
    bus.emit('round:resolved',{correct:false,selectedAnswer:true,mistakeProtected:false,remainingMistakeChances:0,nextLevel:0,completed:false})
    bus.emit('round:started',start)
    now=26000
    bus.emit('round:resolved',{correct:true,selectedAnswer:false,mistakeProtected:false,remainingMistakeChances:0,nextLevel:1,completed:false})
    const answers=fetch.mock.calls.map(([,init])=>JSON.parse(String(init.body))).filter(e=>e.kind==='round_answered')
    expect(answers.map(e=>e.activeMs)).toEqual([3000,3000])
    expect(answers[0].runId).not.toBe(answers[1].runId)
  } finally {stop();vi.restoreAllMocks();vi.unstubAllEnvs();vi.unstubAllGlobals()}
})
