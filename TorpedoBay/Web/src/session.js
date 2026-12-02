import { freshTubes } from "./engine.js"

export const BETS = [1, 2, 5, 10, 20, 40, 50, 100]
export const BONUS_PRICE = { hunter: 90, pack: 150 }
export const BONUS_SPINS = 8
const START_CREDITS = 10000
const MAX_MULTIPLE = 36000
const SESSION_EVENT = "torpedo-session"

function normalize(data = {}) {
  const count = (value) => Number.isSafeInteger(value) && value >= 0
  const state = {
    balance: count(data.balance) ? data.balance : START_CREDITS,
    bet: BETS.includes(data.bet) ? data.bet : 10,
    win: count(data.win) ? data.win : 0,
    spinWin: count(data.spinWin) ? data.spinWin : count(data.win) ? data.win : 0,
    mode: "base", remaining: 0, sticky: 0, tubes: freshTubes(), heights: null,
  }
  if (
    Object.hasOwn(BONUS_PRICE, data.mode) && count(data.remaining) && data.remaining > 0
    && count(data.sticky) && state.win < state.bet * MAX_MULTIPLE
    && Array.isArray(data.tubes) && data.tubes.length === 4 && data.tubes.every((n) => count(n) && n <= 9)
    && (data.heights === null || (
      Array.isArray(data.heights) && data.heights.length === 6
      && data.heights.every((n) => count(n) && n >= 2 && n <= 8)
    ))
  ) {
    Object.assign(state, {
      mode: data.mode, remaining: data.remaining, sticky: data.sticky,
      tubes: data.tubes, heights: data.heights,
    })
  }
  return state
}

function enterBonus(state, mode, sticky) {
  return { ...state, mode, remaining: BONUS_SPINS, sticky, tubes: freshTubes(), heights: null }
}

function resolveSpin(engine, before, allowPaidSpin) {
  const bonus = before.mode !== "base"
  if (!bonus && (!allowPaidSpin || before.balance < before.bet)) return null
  const outcome = engine.spin({
    mode: before.mode,
    bet: before.bet,
    sticky: before.sticky,
    tubes: before.tubes,
    heights: before.heights,
    roundWin: bonus ? before.win : 0,
    maxWin: before.bet * MAX_MULTIPLE,
  })
  let after = {
    ...before,
    balance: before.balance + outcome.totalWin - (bonus ? 0 : before.bet),
    win: (bonus ? before.win : 0) + outcome.totalWin,
    spinWin: outcome.totalWin,
  }
  if (outcome.triggered) {
    after = enterBonus(after, outcome.triggered, outcome.sticky)
  } else if (bonus) {
    const remaining = outcome.capped ? 0 : before.remaining - 1 + outcome.extraSpins
    Object.assign(after, {
      remaining,
      mode: remaining ? before.mode : "base",
      sticky: remaining ? outcome.sticky : 0,
      tubes: remaining ? outcome.tubes : freshTubes(),
      heights: remaining ? outcome.heights : null,
    })
  }
  return { after, outcome }
}

export function createSession(engine, initial, saveLocal) {
  const native = globalThis.window?.webkit?.messageHandlers?.gameSession
  let local = normalize(initial)

  async function snapshot() {
    if (!native) return { state: local }
    const { saved, revision } = await native.postMessage({ action: "read" })
    let state = local
    if (saved) {
      try { state = normalize(JSON.parse(saved)) } catch { /* use initial state */ }
    }
    return { state, revision }
  }

  async function transact(change) {
    if (!native) {
      const before = local
      const result = change(before)
      if (!result) return { before, after: before, changed: false }
      local = result.after
      saveLocal?.(local)
      return { before, ...result, changed: true }
    }
    while (true) {
      const { state: before, revision } = await snapshot()
      const result = change(before)
      if (!result) return { before, after: before, changed: false }
      const saved = await native.postMessage({ action: "write", revision, state: JSON.stringify(result.after) })
      if (saved) return { before, ...result, changed: true }
    }
  }

  return {
    async read() { return (await snapshot()).state },
    listen(refresh) {
      if (native) window.addEventListener(SESSION_EVENT, refresh)
    },
    spin(allowPaidSpin = true, expected) {
      return transact((before) => {
        if (expected && (before.mode !== expected.mode || before.bet !== expected.bet)) return null
        return resolveSpin(engine, before, allowPaidSpin)
      })
    },
    stepBet(direction) {
      return transact((before) => {
        const bet = BETS[BETS.indexOf(before.bet) + direction]
        if (before.mode !== "base" || !bet) return null
        return { after: { ...before, bet } }
      })
    },
    setBet(bet) {
      return transact((before) => {
        if (before.mode !== "base" || !BETS.includes(bet) || before.bet === bet) return null
        return { after: { ...before, bet } }
      })
    },
    buy(mode, quotedBet) {
      return transact((before) => {
        if (before.mode !== "base" || before.bet !== quotedBet || !Object.hasOwn(BONUS_PRICE, mode)) return null
        const cost = BONUS_PRICE[mode] * before.bet
        if (before.balance < cost) return null
        return { after: enterBonus({ ...before, balance: before.balance - cost, win: 0, spinWin: 0 }, mode, 0) }
      })
    },
    refill() {
      return transact((before) => {
        if (before.mode !== "base" || before.balance > 0) return null
        return { after: { ...before, balance: START_CREDITS, win: 0, spinWin: 0 } }
      })
    },
    grant(amount) {
      return transact((before) => {
        const balance = before.balance + amount
        if (!Number.isSafeInteger(balance) || balance < 0) return null
        return { after: { ...before, balance } }
      })
    },
  }
}
