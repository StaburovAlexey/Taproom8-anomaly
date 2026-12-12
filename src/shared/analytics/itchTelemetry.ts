import { gameEventBus } from '@/shared/events'

const PLAYER_KEY = 'taproom8.itch.player'

function readPlayerId(): string | null {
  try {
    const saved = localStorage.getItem(PLAYER_KEY)
    if (saved && /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(saved)) return saved
    const id = crypto.randomUUID()
    localStorage.setItem(PLAYER_KEY, id)
    return id
  } catch {
    return null
  }
}

export function startItchTelemetry(): () => void {
  const configured = import.meta.env.VITE_TAPROOM_EVENTS_URL as string | undefined
  if (!configured || typeof crypto.randomUUID !== 'function') return () => {}
  let endpoint: URL
  try {
    endpoint = new URL(configured)
    if (endpoint.protocol !== 'https:' && !(endpoint.protocol === 'http:' && ['localhost','127.0.0.1'].includes(endpoint.hostname))) {
      return () => {}
    }
  } catch {
    return () => {}
  }
  const playerId = readPlayerId()
  const sessionId = crypto.randomUUID()
  const device = window.matchMedia('(pointer: coarse)').matches ? 'touch' : 'desktop'
  const build = (import.meta.env.VITE_TAPROOM_BUILD as string | undefined) || 'itch-0.0.0.2'
  let runId: string | null = null
  let round: { roundId: string; level: number; anomaly: string | null } | null = null
  let resetOnNextRound = false
  let runActiveMs = 0
  let activeSince: number | null = null
  let gameplayActive = false
  let platformPaused = false
  let ready = false
  let loadError = false

  const send = (kind: string, extra: Record<string, unknown> = {}) => {
    void fetch(endpoint, {method:'POST', headers:{'Content-Type':'application/json'}, credentials:'omit', keepalive:true,
      body:JSON.stringify({id:crypto.randomUUID(),sessionId,playerId,kind,device,build,...extra})}).catch(()=>{})
  }
  const activeTime = () => Math.min(86_400_000, Math.round(runActiveMs + (activeSince===null ? 0 : performance.now()-activeSince)))
  const syncClock = () => {
    if (runId && gameplayActive && !platformPaused) {
      activeSince ??= performance.now()
    } else if (activeSince !== null) {
      runActiveMs += performance.now() - activeSince
      activeSince = null
    }
  }
  const begin = () => {
    runId = crypto.randomUUID()
    resetOnNextRound = false
    runActiveMs = 0
    activeSince = null
    round = null
    syncClock()
    send('run_started', {runId})
  }
  const cleanups = [
    gameEventBus.on('platform:ready', () => {
      if (ready) return
      ready = true
      send('ready',{loadMs:Math.min(86_400_000,Math.round(performance.now()))})
    }),
    gameEventBus.on('engine:error', ({recoverable}) => {
      if(!recoverable&&!ready&&!loadError){loadError=true;send('load_error')}
    }),
    gameEventBus.on('session:start-requested', begin),
    gameEventBus.on('session:abandon-requested', () => {runId=null; round=null; activeSince=null}),
    gameEventBus.on('gameplay:activity-changed', ({active}) => {
      gameplayActive = active
      syncClock()
    }),
    gameEventBus.on('platform:pause-state-changed', ({paused}) => {
      platformPaused = paused
      syncClock()
    }),
    gameEventBus.on('round:started', ({level,anomalyId}) => {
      if(resetOnNextRound && level===0) begin()
      if(!runId) return
      round={roundId:crypto.randomUUID(),level,anomaly:anomalyId}
      send('round_shown',{runId,...round})
    }),
    gameEventBus.on('round:resolved', ({correct, selectedAnswer, completed}) => {
      if(!runId||!round) return
      const activeMs=activeTime()
      send('round_answered',{runId,...round,correct,choice:selectedAnswer,activeMs})
      round=null
      if(completed) send('win',{runId,activeMs})
      else if(!correct) resetOnNextRound=true
    }),
  ]
  return () => cleanups.forEach(fn=>fn())
}
