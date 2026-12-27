import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'

import {
  PLAY_LEVEL_UP_EVENT,
  buildLevelCelebrationKey,
  hasLevelBeenCelebrated,
  markLevelAsCelebrated,
  triggerLevelUpCinematic,
} from '../lib/impacto-play/hudEvents.ts'
import { getLevelProgress, getXPForLevel, MAX_LEVEL } from '../lib/impacto-play/rewards.ts'

const ROOT = process.cwd()

function readProjectFile(relPath) {
  return fs.readFileSync(path.join(ROOT, relPath), 'utf8')
}

test('hudEvents deduplica níveis celebrados e dispara CustomEvent corretamente', () => {
  const key = buildLevelCelebrationKey('player-xyz', 14)
  assert.equal(key, 'player-xyz:14')
  assert.equal(hasLevelBeenCelebrated('player-xyz', 14), false)

  markLevelAsCelebrated('player-xyz', 14)
  assert.equal(hasLevelBeenCelebrated('player-xyz', 14), true)
  assert.equal(hasLevelBeenCelebrated('player-xyz', 15), false)

  // Mock browser window + CustomEvent to verify triggerLevelUpCinematic
  const origWindow = globalThis.window
  const origCustomEvent = globalThis.CustomEvent
  const dispatched = []
  globalThis.CustomEvent = class MockCustomEvent {
    constructor(type, init) {
      this.type = type
      this.detail = init?.detail
    }
  }
  globalThis.window = {
    dispatchEvent(ev) {
      dispatched.push(ev)
      return true
    },
  }

  try {
    let dismissedCalled = false
    triggerLevelUpCinematic({
      oldLevel: 10,
      newLevel: 10,
      onAfterDismiss: () => {
        dismissedCalled = true
      },
    })
    assert.equal(dismissedCalled, true, 'Deve executar onAfterDismiss se não houve subida de nível')
    assert.equal(dispatched.length, 0)

    triggerLevelUpCinematic({
      playerId: 'player-xyz',
      oldLevel: 14,
      newLevel: 15,
      totalXp: getXPForLevel(15) + 45,
      source: 'solo',
    })
    assert.equal(dispatched.length, 1)
    assert.equal(dispatched[0].type, PLAY_LEVEL_UP_EVENT)
    assert.equal(dispatched[0].detail.newLevel, 15)
    assert.equal(dispatched[0].detail.source, 'solo')
  } finally {
    globalThis.window = origWindow
    globalThis.CustomEvent = origCustomEvent
  }
})

test('LevelUpCinematicOverlay segue acessibilidade nativa <dialog>, 4 atos e Canvas 2D', () => {
  const src = readProjectFile('components/impacto-play/LevelUpCinematicOverlay.tsx')
  assert.ok(src.includes('<dialog'), 'Deve usar elemento nativo <dialog> no Top Layer')
  assert.ok(src.includes('dialog.showModal()'), 'Deve abrir com showModal()')
  assert.ok(src.includes('useReducedMotion()'), 'Deve respeitar prefers-reduced-motion')
  assert.ok(src.includes('<canvas'), 'Deve renderizar partículas físicas em Canvas 2D dedicado')
  assert.ok(src.includes('document.hidden'), 'Deve pausar loop de animação quando a aba estiver oculta')
  assert.ok(src.includes('playSfx.levelUpAnticipation()'), 'Deve tocar áudio de antecipação')
  assert.ok(src.includes('playSfx.levelUp()'), 'Deve tocar fanfarra principal de Level Up')
  assert.ok(src.includes('playSfx.levelUpPop('), 'Deve tocar som interativo ao soltar fogos na tela')
  assert.ok(src.includes('getLevelProgress('), 'Deve exibir barra de progresso spillover no novo nível')
  assert.ok(src.includes("detail.source !== 'preview'"), 'Prévia não deve marcar nível real como celebrado')

  // Verify spillover XP calculation for MAX_LEVEL and mid levels
  const p15 = getLevelProgress(getXPForLevel(15) + 120)
  assert.equal(p15.level, 15)
  assert.equal(p15.xpInLevel, 120)
  assert.ok(p15.percentage > 0 && p15.percentage < 100)

  const pMax = getLevelProgress(getXPForLevel(MAX_LEVEL) + 500)
  assert.equal(pMax.level, MAX_LEVEL)
})

test('Layout, Sidebar, Modos de Jogo e APIs estão integrados ao LevelUpCinematicOverlay', () => {
  const layoutSrc = readProjectFile('app/impacto-play/layout.tsx')
  assert.equal((layoutSrc.match(/<LevelUpCinematicOverlay\s*\/>/g) || []).length, 2)

  const sidebarSrc = readProjectFile('components/impacto-play/SidebarImpactoPlay.tsx')
  assert.ok(sidebarSrc.includes('triggerLevelUpCinematic('))
  assert.ok(sidebarSrc.includes('prevTelemetryLevelRef'))

  for (const file of [
    'app/impacto-play/solo/page.tsx',
    'app/impacto-play/duelos/[duelId]/page.tsx',
    'app/impacto-play/arena/[roomId]/page.tsx',
    'app/impacto-play/page.tsx',
    'app/impacto-play/missoes/page.tsx',
    'components/impacto-play/TiersAndLevelsModal.tsx',
  ]) {
    const content = readProjectFile(file)
    assert.ok(content.includes('triggerLevelUpCinematic('), `${file} deve disparar triggerLevelUpCinematic`)
  }

  const soloApi = readProjectFile('app/api/impacto-play/solo/answer/route.ts')
  assert.ok(soloApi.includes('oldLevel:') && soloApi.includes('totalXp:'))

  const duelApi = readProjectFile('app/api/impacto-play/duels/[duelId]/route.ts')
  assert.ok(duelApi.includes('oldLevel:') && duelApi.includes('totalXp:'))

  const roomApi = readProjectFile('app/api/impacto-play/rooms/[roomId]/route.ts')
  assert.ok(roomApi.includes('myProfileTelemetry'))

  const playCss = readProjectFile('app/impacto-play/play.css')
  assert.ok(playCss.includes('dialog.play-levelup-dialog:modal'))
  assert.ok(playCss.includes('overscroll-behavior: contain'))
})
