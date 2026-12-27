import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'

import { PLAY_THEMES, isValidPlayTheme } from '../lib/impacto-play/types.ts'
import {
  AI_BEHAVIOR_PRESETS,
  createDefaultAiBehaviorConfig,
  createDefaultImpactoPlayConfig,
  normalizeAiBehaviorConfig,
  normalizeImpactoPlayConfig,
} from '../lib/impacto-play/playConfig.ts'
import {
  buildAiBehaviorPromptDirectives,
  buildReadabilityPromptRules,
  getGeminiTemperatureForCreativity,
  getReadabilityBudget,
} from '../lib/impacto-play/questionReadability.ts'
import { pickUnderrepresentedSubtopics } from '../lib/impacto-play/curriculumCatalog.ts'
import { isSimuladoQuestionRow, selectQuestionsFromPool } from '../lib/impacto-play/questionSelection.ts'
import { parseValidGradeYear, resolveLowestGradeFromSeries } from '../lib/impacto-play/roomBalancing.ts'

const ROOT = process.cwd()

function readRepo(relPath) {
  return fs.readFileSync(path.join(ROOT, relPath), 'utf8')
}

test('Tema Conhecimentos Gerais existe no catálogo, currículo e validação de temas', () => {
  const gk = PLAY_THEMES.find(t => t.id === 'conhecimentos_gerais')
  assert.ok(gk, 'PLAY_THEMES deve conter conhecimentos_gerais')
  assert.equal(gk.label, 'Conhecimentos Gerais')
  assert.equal(isValidPlayTheme('conhecimentos_gerais'), true)
  assert.equal(isValidPlayTheme(''), false)
  assert.equal(isValidPlayTheme('tema_inexistente'), false)

  for (const stage of ['ei', 'ef1', 'ef2', 'em']) {
    const sub = pickUnderrepresentedSubtopics({
      theme: 'conhecimentos_gerais',
      stage,
      count: 3,
    })
    assert.equal(sub.chosen.length, 3, `conhecimentos_gerais deve ter subtópicos para ${stage}`)
  }
})

test('Aleatório NUNCA seleciona questões dos simulados (theme, origin ou simulado_questao_id)', () => {
  const baseOpts = [
    { id: 'a', text: 'Resposta Certa', isCorrect: true },
    { id: 'b', text: 'Alternativa B', isCorrect: false },
    { id: 'c', text: 'Alternativa C', isCorrect: false },
    { id: 'd', text: 'Alternativa D', isCorrect: false },
  ]

  const candidates = [
    {
      id: 'sim-theme',
      theme: 'simulados',
      origin: 'manual',
      grade_min: 6,
      grade_max: 8,
      difficulty: 'medium',
      question_text: 'Questão com theme simulados',
      options: baseOpts,
      is_active: true,
    },
    {
      id: 'sim-origin',
      theme: 'matematica',
      origin: 'simulados',
      simulado_questao_id: 'sim-123',
      grade_min: 6,
      grade_max: 8,
      difficulty: 'medium',
      question_text: 'Questão de matemática importada de simulado',
      options: baseOpts,
      is_active: true,
    },
    {
      id: 'sim-ext-id',
      theme: 'ciencias',
      origin: 'ai',
      simulado_questao_id: 'prova-456',
      grade_min: 6,
      grade_max: 8,
      difficulty: 'medium',
      question_text: 'Questão vinculada a simulado_questao_id',
      options: baseOpts,
      is_active: true,
    },
    {
      id: 'ok-gk',
      theme: 'conhecimentos_gerais',
      origin: 'ai',
      grade_min: 6,
      grade_max: 8,
      difficulty: 'medium',
      question_text: 'Qual é o maior oceano do planeta Terra?',
      options: [
        { id: 'a', text: 'Oceano Pacífico', isCorrect: true },
        { id: 'b', text: 'Oceano Atlântico', isCorrect: false },
        { id: 'c', text: 'Oceano Índico', isCorrect: false },
        { id: 'd', text: 'Oceano Ártico', isCorrect: false },
      ],
      is_active: true,
    },
  ]

  assert.equal(isSimuladoQuestionRow(candidates[0]), true)
  assert.equal(isSimuladoQuestionRow(candidates[1]), true)
  assert.equal(isSimuladoQuestionRow(candidates[2]), true)
  assert.equal(isSimuladoQuestionRow(candidates[3]), false)

  const sel = selectQuestionsFromPool({
    candidates,
    theme: 'aleatorio',
    effectiveDifficulty: 'medium',
    gradeYear: 7,
    count: 4,
    historyByQuestionId: new Map(),
  })

  assert.deepEqual(
    sel.selected.map(q => q.id),
    ['ok-gk'],
    'Aleatório deve retornar apenas questões não-simulados'
  )

  const engineSrc = readRepo('lib/impacto-play/questionEngine.ts')
  assert.ok(
    engineSrc.includes("params.theme !== 'aleatorio'"),
    'questionEngine não deve fazer bridge de simulados quando theme === aleatorio'
  )

  const sqlMig = readRepo('supabase/migrations/20261227120000_impacto_play_exclude_simulados_from_aleatorio.sql')
  assert.ok(sqlMig.includes("q.theme <> 'simulados'"))
  assert.ok(sqlMig.includes("q.origin <> 'simulados'"))
  assert.ok(sqlMig.includes('q.simulado_questao_id IS NULL'))
})

test('Todos os modos iniciam sem tema pré-selecionado e exigem seleção obrigatória no cliente e servidor', () => {
  const uiChecks = [
    { file: 'app/impacto-play/solo/page.tsx', pattern: "useState<PlayTheme | ''>('')" },
    { file: 'app/impacto-play/duelos/page.tsx', pattern: "useState<PlayTheme | ''>('')" },
    { file: 'components/impacto-play/arena/CreateArenaRoomDialog.tsx', pattern: "useState<PlayTheme | ''>('')" },
    { file: 'components/impacto-play/hub/QuickKahootDialog.tsx', pattern: "useState<PlayTheme | ''>('')" },
    { file: 'app/impacto-play/professor/page.tsx', pattern: "useState<PlayTheme | ''>('')" },
    { file: 'components/impacto-play/QuestionBankModalDialogs.tsx', pattern: "useState<PlayTheme | ''>('')" },
  ]
  for (const check of uiChecks) {
    const src = readRepo(check.file)
    assert.ok(src.includes(check.pattern), `${check.file} deve iniciar o tema vazio ('')`)
  }

  const presetsSrc = readRepo('components/impacto-play/arena/types.ts')
  assert.ok(!presetsSrc.includes("theme: 'aleatorio'") && !presetsSrc.includes("theme: 'matematica'"))

  const apiChecks = [
    'app/api/impacto-play/solo/start/route.ts',
    'app/api/impacto-play/duels/route.ts',
    'app/api/impacto-play/rooms/route.ts',
    'app/api/impacto-play/ai/route.ts',
  ]
  for (const apiFile of apiChecks) {
    const src = readRepo(apiFile)
    assert.ok(src.includes('isValidPlayTheme'), `${apiFile} deve validar isValidPlayTheme no servidor`)
  }
})

test('Configurações da IA: normalização, linguagem infantil/jovial, adaptação por turma e painel admin', () => {
  const def = createDefaultAiBehaviorConfig()
  assert.equal(def.languageStyle, 'jovial_dinamico')
  assert.equal(def.gradeAdaptationMode, 'adaptativo_participantes')
  assert.equal(def.avoidAcademicFormalism, true)
  assert.equal(def.avoidNegativeTraps, true)
  assert.equal(def.safetyAndEthicsFilter, true)
  assert.ok(AI_BEHAVIOR_PRESETS.length >= 4)

  const norm = normalizeAiBehaviorConfig({
    languageStyle: 'infantil_ludico',
    gradeAdaptationMode: 'invalido',
    useEmojisInQuestions: 'animado',
    concisenessLevel: 'ultra_curto',
    creativityLevel: 'criativa',
    avoidAcademicFormalism: false,
    customInstructions: '  Use nomes brasileiros   e frases curtas!  ' + 'x'.repeat(600),
  })
  assert.equal(norm.languageStyle, 'infantil_ludico')
  assert.equal(norm.gradeAdaptationMode, 'adaptativo_participantes')
  assert.equal(norm.useEmojisInQuestions, 'animado')
  assert.equal(norm.concisenessLevel, 'ultra_curto')
  assert.equal(norm.avoidAcademicFormalism, false)
  assert.equal(norm.customInstructions.length, 500)

  const fullCfg = normalizeImpactoPlayConfig({ aiBehavior: norm })
  assert.equal(fullCfg.aiBehavior.languageStyle, 'infantil_ludico')
  assert.equal(createDefaultImpactoPlayConfig().aiBehavior.languageStyle, 'jovial_dinamico')

  // Orçamento ultra-curto reduz limites vs padrão
  const normalBudget = getReadabilityBudget(3, 'equilibrado')
  const ultraBudget = getReadabilityBudget(3, 'ultra_curto')
  assert.ok(ultraBudget.maxStemChars < normalBudget.maxStemChars)
  assert.ok(ultraBudget.maxOptionChars < normalBudget.maxOptionChars)

  // Temperatura por criatividade
  assert.ok(getGeminiTemperatureForCreativity('precisa') < getGeminiTemperatureForCreativity('equilibrada'))
  assert.ok(getGeminiTemperatureForCreativity('equilibrada') < getGeminiTemperatureForCreativity('criativa'))

  // Diretrizes específicas para público infantil e múltiplas turmas
  const directivesChild = buildAiBehaviorPromptDirectives({
    gradeYear: 2,
    gradeLabel: '2º Ano',
    participantGrades: '2º Ano vs 4º Ano (calibrado para 2º Ano)',
    aiBehavior: norm,
  }).join('\n')
  assert.ok(directivesChild.includes('Público infantil'))
  assert.ok(directivesChild.includes('INFANTIL & LÚDICO'))
  assert.ok(directivesChild.includes('2º Ano vs 4º Ano'))

  const rulesYouth = buildReadabilityPromptRules(7, createDefaultAiBehaviorConfig(), '7º Ano', '7º Ano A')
  assert.ok(rulesYouth.includes('JOVIAL & DINÂMICO'))
  assert.ok(rulesYouth.includes('7º Ano A'))

  // Resolução de Educação Infantil no balanceamento de sala
  assert.equal(parseValidGradeYear('Educação Infantil'), 1)
  const lowestEi = resolveLowestGradeFromSeries(['Educação Infantil', '3º Ano'])
  assert.equal(lowestEi?.label, 'Educação Infantil')
  assert.equal(lowestEi?.isEarlyChildhood, true)

  // UI e rota de preview em Configurações
  const aiSectionSrc = readRepo('components/impacto-play/admin/AiBehaviorSettingsSection.tsx')
  assert.ok(aiSectionSrc.includes('AI_BEHAVIOR_PRESETS'))
  assert.ok(aiSectionSrc.includes('preview_questions'))
  const aiTabSrc = readRepo('components/impacto-play/admin/AiKeySettingsTab.tsx')
  assert.ok(aiTabSrc.includes('AiBehaviorSettingsSection'))
  const aiRouteSrc = readRepo('app/api/impacto-play/config/ai/route.ts')
  assert.ok(aiRouteSrc.includes("action === 'preview_questions'"))
  assert.ok(aiRouteSrc.includes("actor.actorRole !== 'admin'"))
})
