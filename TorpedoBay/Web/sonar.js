import { TITLES, createEngine } from "./src/engine.js"

import { BETS, BONUS_PRICE, BONUS_SPINS, createSession } from "./src/session.js"
const MODE_NAMES = { base: "", hunter: "Leise Jagd", pack: "Rudeltaktik" }
const GLYPHS = {
  ten: "10", jack: "J", queen: "Q", king: "K", ace: "A",
  cook: "KO", radio: "FU", engineer: "MA", officer: "OF", captain: "KP",
  sonar: "◎", mine: "✷", depth: "↓", periscope: "⊕", torpedo: "➤",
}
const SPECIALS = new Set(["sonar", "mine", "depth", "periscope", "torpedo"])
const engine = createEngine()
const session = createSession(engine)
const credits = new Intl.NumberFormat("de-DE")
const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)")
const ui = Object.fromEntries(
  ["screen", "reels", "signal", "lights", "multiplier", "balance", "win", "bet", "mode", "spin", "open", "quit",
    "effect", "bonus", "bonus-menu", "buy-hunter", "buy-pack"]
    .map((id) => [id, document.getElementById(id)])
)

let state = await session.read()
let busy = false
let quotedBet = state.bet
let grid = engine.attract(state.mode)

function tellApp(action) {
  window.webkit?.messageHandlers?.sonar?.postMessage({ action })
}

function refresh() {
  const inBonus = state.mode !== "base"
  const empty = state.balance === 0 && !inBonus
  ui.balance.textContent = credits.format(state.balance)
  ui.win.textContent = credits.format(state.win)
  ui.bet.value = state.bet
  ui.bet.disabled = busy || inBonus
  ui.screen.dataset.mode = state.mode
  ui.bonus.disabled = busy
  ui.bonus.hidden = inBonus
  ui.mode.hidden = !inBonus
  if (ui["bonus-menu"].open) {
    if (inBonus) ui["bonus-menu"].close()
    else updatePrices()
  }
  ui.mode.textContent = inBonus ? `${MODE_NAMES[state.mode]} · ${state.remaining} frei` : ""
  ui.spin.textContent = busy ? "Impuls läuft" : inBonus ? "Freispiel starten" : empty ? "Demo-Guthaben auffüllen" : "Impuls senden"
  ui.spin.setAttribute("aria-disabled", String(busy || (!empty && !inBonus && state.balance < state.bet)))
}

function draw(nextGrid, hits = new Set()) {
  grid = nextGrid
  const longest = Math.max(...grid.map((reel) => reel.length))
  ui.reels.replaceChildren(...grid.map((reel, reelIndex) => {
    const column = document.createElement("div")
    column.className = "reel"
    column.style.setProperty("--reel-height", `${reel.length * Math.min(29, 152 / longest)}px`)
    reel.forEach(({ symbol }, row) => {
      const cell = document.createElement("span")
      cell.className = "cell"
      if (SPECIALS.has(symbol)) cell.classList.add("special")
      else if (GLYPHS[symbol].length === 2 && symbol !== "ten") cell.classList.add("crew")
      if (hits.has(`${reelIndex}:${row}`)) cell.classList.add("hit")
      cell.textContent = GLYPHS[symbol]
      cell.title = TITLES[symbol]
      column.append(cell)
    })
    return column
  }))
}

function status(message, mult) {
  ui.signal.textContent = message
  if (mult !== undefined) ui.multiplier.textContent = `×${Math.max(1, mult)}`
}

function showSonar(count) {
  Array.from(ui.lights.children).forEach((light, index) => light.classList.toggle("active", index < count))
}

function pause(ms) {
  if (reducedMotion.matches) return Promise.resolve()
  return new Promise((resolve) => setTimeout(resolve, ms))
}

async function playEffect(scene, duration) {
  if (reducedMotion.matches) return
  ui.effect.dataset.scene = scene
  ui.effect.hidden = false
  await pause(duration)
  ui.effect.hidden = true
}

async function showBonusIntro(mode) {
  ui.screen.dataset.mode = mode
  status(`${MODE_NAMES[mode].toUpperCase()} · ${BONUS_SPINS} FREISPIELE`, state.sticky)
  await playEffect(mode === "hunter" ? "scope" : "arm", 1050)
  draw(engine.attract(mode))
}

async function present(outcome) {
  ui.screen.classList.add("sweeping")
  showSonar(0)
  status("SONAR SUCHT", state.sticky)
  await pause(480)
  ui.screen.classList.remove("sweeping")
  for (const event of outcome.events) {
    if (event.grid) draw(event.grid)
    switch (event.type) {
      case "landed":
        status("ECHO EMPFANGEN")
        await pause(120)
        break
      case "scored":
        draw(grid, new Set(event.lines.flatMap((line) => line.positions.map(({ reel, row }) => `${reel}:${row}`))))
        status(`TREFFER · +${credits.format(event.paid)}`, event.multiplier)
        await pause(230)
        break
      case "fell":
        status("KASKADE")
        await pause(115)
        break
      case "nudged":
        status("TIEFE", event.multiplier)
        await pause(115)
        break
      case "blasted":
        status("MINENECHO", event.multiplier)
        await pause(150)
        break
      case "scope":
        status(event.hit ? "SEHROHR · TREFFER" : "SEHROHR · VORBEI")
        await playEffect(event.hit ? "scope-hit" : "scope-miss", 850)
        break
      case "charged":
        status(`ROHRE · ${event.tubes.filter(Boolean).length}/4`)
        await pause(110)
        break
      case "launched":
        status("TORPEDO LOS", event.sticky)
        await playEffect("launch", 930)
        break
    }
  }
  draw(outcome.finalGrid)
  showSonar(outcome.sonarCount)
  if (outcome.capped) status("MAXIMALGEWINN")
  else if (outcome.triggered) await showBonusIntro(outcome.triggered)
  else if (outcome.extraSpins) status(`+${outcome.extraSpins} FREISPIELE`)
  else if (outcome.totalWin) status(`TREFFER · +${credits.format(outcome.totalWin)}`)
  else status("KEIN TREFFER")
}

function applySnapshot(snapshot) {
  const changedMode = state.mode !== snapshot.mode
  state = snapshot
  if (changedMode) {
    status(state.mode === "base" ? "SONAR BEREIT" : MODE_NAMES[state.mode].toUpperCase(), state.sticky)
    draw(engine.attract(state.mode))
  }
  refresh()
}

async function act(operation) {
  if (busy) return
  busy = true
  refresh()
  try {
    await operation()
    applySnapshot(await session.read())
  } catch (error) {
    console.error(error)
    status("SPIELSTAND NICHT VERFÜGBAR")
  } finally {
    busy = false
    refresh()
  }
}

function spin() {
  if (ui.spin.getAttribute("aria-disabled") === "true") return
  return act(async () => {
    if (state.mode === "base" && state.balance === 0) {
      const result = await session.refill()
      if (result.changed) status("SONAR BEREIT", 1)
      return
    }

    const { after, outcome } = await session.spin(true, state)
    if (!outcome) return
    state = after
    await present(outcome)
  })
}

function updatePrices() {
  quotedBet = state.bet
  for (const [mode, multiplier] of Object.entries(BONUS_PRICE)) {
    const button = ui[`buy-${mode}`]
    const cost = multiplier * quotedBet
    button.querySelector(".bonus-cost").textContent = `${credits.format(cost)} Demo-Kredite`
    button.disabled = state.balance < cost
  }
}

function buy(mode) {
  const bet = quotedBet
  ui["bonus-menu"].close()
  return act(async () => {
    const result = await session.buy(mode, bet)
    if (!result.changed) {
      status("BONUS NICHT VERFÜGBAR")
      return
    }
    state = result.after
    showSonar(0)
    await showBonusIntro(mode)
  })
}

for (const amount of BETS) ui.bet.add(new Option(amount, amount))
ui.bet.addEventListener("change", () => {
  const bet = Number(ui.bet.value)
  act(() => session.setBet(bet))
})
ui.spin.addEventListener("click", spin)
ui.bonus.addEventListener("click", () => {
  updatePrices()
  ui["bonus-menu"].showModal()
})
ui["buy-hunter"].addEventListener("click", () => buy("hunter"))
ui["buy-pack"].addEventListener("click", () => buy("pack"))
session.listen(async () => {
  if (busy) return
  try {
    const snapshot = await session.read()
    if (!busy) applySnapshot(snapshot)
  } catch (error) {
    console.error(error)
  }
})
ui.open.addEventListener("click", () => tellApp("open"))
ui.quit.addEventListener("click", () => tellApp("quit"))
draw(grid)
status(state.mode === "base" ? "SONAR BEREIT" : MODE_NAMES[state.mode].toUpperCase(), state.sticky)
refresh()
