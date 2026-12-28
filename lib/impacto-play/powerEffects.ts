import type { PassivePowerId } from './passivePowers'
import type { PlayPowerType } from './types'

export interface PlayPowerEffectsConfig {
  turboHits: number
  reflexoPoints: number
  freezeSeconds: number
  supernovaBonusPct: number
  eliminateCount: number
  duplaEscolhaPct: number
  bombaRelogioTarget: number
  bombaRelogioPoints: number
  apostaMaximaBonusPct: number
}

export interface PassivePowerEffectsConfig {
  zeusStreakTarget: number
  poseidonCorrectTarget: number
  fenixWrongStreakTarget: number
  dragaoAncestralBonusPct: number
  cronosTimeBonusPct: number
  midasBonusPct: number
  horusIntervalQuestions: number
  thorCorrectTarget: number
  thorEnergyGain: number
  aquilesBonusPct: number
  entidadeQuanticaChancePct: number
  bigBangMinAccuracyPct: number
  bigBangEnergyGain: number
  bigBangBonusPoints: number
  zeroAbsolutoSeconds: number
  krakenCorrectTarget: number
  krakenDiscountCharges: number
  krakenDiscountEnergy: number
  merlinDistinctPowersTarget: number
  tesouroPirataTarget: number
}

export interface NumericEffectBound {
  min: number
  max: number
  step: number
  defaultValue: number
}

export const POWER_EFFECT_BOUNDS: Record<keyof PlayPowerEffectsConfig, NumericEffectBound> = {
  turboHits: { min: 1, max: 10, step: 1, defaultValue: 3 },
  reflexoPoints: { min: 10, max: 200, step: 5, defaultValue: 45 },
  freezeSeconds: { min: 3, max: 60, step: 1, defaultValue: 10 },
  supernovaBonusPct: { min: 5, max: 200, step: 5, defaultValue: 25 },
  eliminateCount: { min: 1, max: 3, step: 1, defaultValue: 2 },
  duplaEscolhaPct: { min: 10, max: 100, step: 5, defaultValue: 60 },
  bombaRelogioTarget: { min: 2, max: 8, step: 1, defaultValue: 3 },
  bombaRelogioPoints: { min: 50, max: 2000, step: 50, defaultValue: 300 },
  apostaMaximaBonusPct: { min: 50, max: 300, step: 25, defaultValue: 100 },
}

export const PASSIVE_POWER_EFFECT_BOUNDS: Record<keyof PassivePowerEffectsConfig, NumericEffectBound> = {
  zeusStreakTarget: { min: 1, max: 10, step: 1, defaultValue: 3 },
  poseidonCorrectTarget: { min: 1, max: 10, step: 1, defaultValue: 4 },
  fenixWrongStreakTarget: { min: 1, max: 5, step: 1, defaultValue: 2 },
  dragaoAncestralBonusPct: { min: 5, max: 200, step: 5, defaultValue: 30 },
  cronosTimeBonusPct: { min: 5, max: 150, step: 5, defaultValue: 30 },
  midasBonusPct: { min: 5, max: 200, step: 5, defaultValue: 20 },
  horusIntervalQuestions: { min: 1, max: 10, step: 1, defaultValue: 3 },
  thorCorrectTarget: { min: 1, max: 10, step: 1, defaultValue: 4 },
  thorEnergyGain: { min: 1, max: 5, step: 1, defaultValue: 5 },
  aquilesBonusPct: { min: 5, max: 200, step: 5, defaultValue: 20 },
  entidadeQuanticaChancePct: { min: 5, max: 100, step: 5, defaultValue: 15 },
  bigBangMinAccuracyPct: { min: 50, max: 100, step: 5, defaultValue: 80 },
  bigBangEnergyGain: { min: 1, max: 5, step: 1, defaultValue: 5 },
  bigBangBonusPoints: { min: 50, max: 2000, step: 50, defaultValue: 300 },
  zeroAbsolutoSeconds: { min: 1, max: 20, step: 1, defaultValue: 5 },
  krakenCorrectTarget: { min: 1, max: 10, step: 1, defaultValue: 3 },
  krakenDiscountCharges: { min: 1, max: 10, step: 1, defaultValue: 3 },
  krakenDiscountEnergy: { min: 1, max: 5, step: 1, defaultValue: 1 },
  merlinDistinctPowersTarget: { min: 1, max: 10, step: 1, defaultValue: 3 },
  tesouroPirataTarget: { min: 2, max: 10, step: 1, defaultValue: 3 },
}

function clampBound(value: unknown, bound: NumericEffectBound): number {
  const num = Number(value)
  if (!Number.isFinite(num)) return bound.defaultValue
  return Math.min(bound.max, Math.max(bound.min, Math.round(num)))
}

export function createDefaultPowerEffects(): PlayPowerEffectsConfig {
  return {
    turboHits: POWER_EFFECT_BOUNDS.turboHits.defaultValue,
    reflexoPoints: POWER_EFFECT_BOUNDS.reflexoPoints.defaultValue,
    freezeSeconds: POWER_EFFECT_BOUNDS.freezeSeconds.defaultValue,
    supernovaBonusPct: POWER_EFFECT_BOUNDS.supernovaBonusPct.defaultValue,
    eliminateCount: POWER_EFFECT_BOUNDS.eliminateCount.defaultValue,
    duplaEscolhaPct: POWER_EFFECT_BOUNDS.duplaEscolhaPct.defaultValue,
    bombaRelogioTarget: POWER_EFFECT_BOUNDS.bombaRelogioTarget.defaultValue,
    bombaRelogioPoints: POWER_EFFECT_BOUNDS.bombaRelogioPoints.defaultValue,
    apostaMaximaBonusPct: POWER_EFFECT_BOUNDS.apostaMaximaBonusPct.defaultValue,
  }
}

export function createDefaultPassivePowerEffects(): PassivePowerEffectsConfig {
  return {
    zeusStreakTarget: PASSIVE_POWER_EFFECT_BOUNDS.zeusStreakTarget.defaultValue,
    poseidonCorrectTarget: PASSIVE_POWER_EFFECT_BOUNDS.poseidonCorrectTarget.defaultValue,
    fenixWrongStreakTarget: PASSIVE_POWER_EFFECT_BOUNDS.fenixWrongStreakTarget.defaultValue,
    dragaoAncestralBonusPct: PASSIVE_POWER_EFFECT_BOUNDS.dragaoAncestralBonusPct.defaultValue,
    cronosTimeBonusPct: PASSIVE_POWER_EFFECT_BOUNDS.cronosTimeBonusPct.defaultValue,
    midasBonusPct: PASSIVE_POWER_EFFECT_BOUNDS.midasBonusPct.defaultValue,
    horusIntervalQuestions: PASSIVE_POWER_EFFECT_BOUNDS.horusIntervalQuestions.defaultValue,
    thorCorrectTarget: PASSIVE_POWER_EFFECT_BOUNDS.thorCorrectTarget.defaultValue,
    thorEnergyGain: PASSIVE_POWER_EFFECT_BOUNDS.thorEnergyGain.defaultValue,
    aquilesBonusPct: PASSIVE_POWER_EFFECT_BOUNDS.aquilesBonusPct.defaultValue,
    entidadeQuanticaChancePct: PASSIVE_POWER_EFFECT_BOUNDS.entidadeQuanticaChancePct.defaultValue,
    bigBangMinAccuracyPct: PASSIVE_POWER_EFFECT_BOUNDS.bigBangMinAccuracyPct.defaultValue,
    bigBangEnergyGain: PASSIVE_POWER_EFFECT_BOUNDS.bigBangEnergyGain.defaultValue,
    bigBangBonusPoints: PASSIVE_POWER_EFFECT_BOUNDS.bigBangBonusPoints.defaultValue,
    zeroAbsolutoSeconds: PASSIVE_POWER_EFFECT_BOUNDS.zeroAbsolutoSeconds.defaultValue,
    krakenCorrectTarget: PASSIVE_POWER_EFFECT_BOUNDS.krakenCorrectTarget.defaultValue,
    krakenDiscountCharges: PASSIVE_POWER_EFFECT_BOUNDS.krakenDiscountCharges.defaultValue,
    krakenDiscountEnergy: PASSIVE_POWER_EFFECT_BOUNDS.krakenDiscountEnergy.defaultValue,
    merlinDistinctPowersTarget: PASSIVE_POWER_EFFECT_BOUNDS.merlinDistinctPowersTarget.defaultValue,
    tesouroPirataTarget: PASSIVE_POWER_EFFECT_BOUNDS.tesouroPirataTarget.defaultValue,
  }
}

export function normalizePowerEffects(raw: unknown): PlayPowerEffectsConfig {
  const src = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {}
  return {
    turboHits: clampBound(src.turboHits, POWER_EFFECT_BOUNDS.turboHits),
    reflexoPoints: clampBound(src.reflexoPoints, POWER_EFFECT_BOUNDS.reflexoPoints),
    freezeSeconds: clampBound(src.freezeSeconds, POWER_EFFECT_BOUNDS.freezeSeconds),
    supernovaBonusPct: clampBound(src.supernovaBonusPct, POWER_EFFECT_BOUNDS.supernovaBonusPct),
    eliminateCount: clampBound(src.eliminateCount, POWER_EFFECT_BOUNDS.eliminateCount),
    duplaEscolhaPct: clampBound(src.duplaEscolhaPct, POWER_EFFECT_BOUNDS.duplaEscolhaPct),
    bombaRelogioTarget: clampBound(src.bombaRelogioTarget, POWER_EFFECT_BOUNDS.bombaRelogioTarget),
    bombaRelogioPoints: clampBound(src.bombaRelogioPoints, POWER_EFFECT_BOUNDS.bombaRelogioPoints),
    apostaMaximaBonusPct: clampBound(src.apostaMaximaBonusPct, POWER_EFFECT_BOUNDS.apostaMaximaBonusPct),
  }
}

export function normalizePassivePowerEffects(raw: unknown): PassivePowerEffectsConfig {
  const src = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {}
  return {
    zeusStreakTarget: clampBound(src.zeusStreakTarget, PASSIVE_POWER_EFFECT_BOUNDS.zeusStreakTarget),
    poseidonCorrectTarget: clampBound(
      src.poseidonCorrectTarget,
      PASSIVE_POWER_EFFECT_BOUNDS.poseidonCorrectTarget
    ),
    fenixWrongStreakTarget: clampBound(
      src.fenixWrongStreakTarget,
      PASSIVE_POWER_EFFECT_BOUNDS.fenixWrongStreakTarget
    ),
    dragaoAncestralBonusPct: clampBound(
      src.dragaoAncestralBonusPct,
      PASSIVE_POWER_EFFECT_BOUNDS.dragaoAncestralBonusPct
    ),
    cronosTimeBonusPct: clampBound(
      src.cronosTimeBonusPct,
      PASSIVE_POWER_EFFECT_BOUNDS.cronosTimeBonusPct
    ),
    midasBonusPct: clampBound(src.midasBonusPct, PASSIVE_POWER_EFFECT_BOUNDS.midasBonusPct),
    horusIntervalQuestions: clampBound(
      src.horusIntervalQuestions,
      PASSIVE_POWER_EFFECT_BOUNDS.horusIntervalQuestions
    ),
    thorCorrectTarget: clampBound(src.thorCorrectTarget, PASSIVE_POWER_EFFECT_BOUNDS.thorCorrectTarget),
    thorEnergyGain: clampBound(src.thorEnergyGain, PASSIVE_POWER_EFFECT_BOUNDS.thorEnergyGain),
    aquilesBonusPct: clampBound(src.aquilesBonusPct, PASSIVE_POWER_EFFECT_BOUNDS.aquilesBonusPct),
    entidadeQuanticaChancePct: clampBound(
      src.entidadeQuanticaChancePct,
      PASSIVE_POWER_EFFECT_BOUNDS.entidadeQuanticaChancePct
    ),
    bigBangMinAccuracyPct: clampBound(
      src.bigBangMinAccuracyPct,
      PASSIVE_POWER_EFFECT_BOUNDS.bigBangMinAccuracyPct
    ),
    bigBangEnergyGain: clampBound(
      src.bigBangEnergyGain,
      PASSIVE_POWER_EFFECT_BOUNDS.bigBangEnergyGain
    ),
    bigBangBonusPoints: clampBound(
      src.bigBangBonusPoints,
      PASSIVE_POWER_EFFECT_BOUNDS.bigBangBonusPoints
    ),
    zeroAbsolutoSeconds: clampBound(
      src.zeroAbsolutoSeconds,
      PASSIVE_POWER_EFFECT_BOUNDS.zeroAbsolutoSeconds
    ),
    krakenCorrectTarget: clampBound(
      src.krakenCorrectTarget,
      PASSIVE_POWER_EFFECT_BOUNDS.krakenCorrectTarget
    ),
    krakenDiscountCharges: clampBound(
      src.krakenDiscountCharges,
      PASSIVE_POWER_EFFECT_BOUNDS.krakenDiscountCharges
    ),
    krakenDiscountEnergy: clampBound(
      src.krakenDiscountEnergy,
      PASSIVE_POWER_EFFECT_BOUNDS.krakenDiscountEnergy
    ),
    merlinDistinctPowersTarget: clampBound(
      src.merlinDistinctPowersTarget,
      PASSIVE_POWER_EFFECT_BOUNDS.merlinDistinctPowersTarget
    ),
    tesouroPirataTarget: clampBound(
      src.tesouroPirataTarget,
      PASSIVE_POWER_EFFECT_BOUNDS.tesouroPirataTarget
    ),
  }
}

export function pluralizePt(count: number, singular: string, plural: string): string {
  return count === 1 ? singular : plural
}

export function formatBonusMultiplierLabel(bonusPct: number): string {
  const mult = 1 + bonusPct / 100
  if (Number.isInteger(mult)) return `${mult}×`
  return `${mult.toFixed(2).replace(/\.?0+$/, '').replace('.', ',')}×`
}

export interface ActivePowerDynamicCopy {
  shortDesc: string
  desc: string
  heroTitle?: string
  kicker?: string
  badgeText?: string
}

export function getActivePowerDynamicCopy(
  powerId: PlayPowerType,
  effects?: Partial<PlayPowerEffectsConfig>
): ActivePowerDynamicCopy | null {
  const eff = normalizePowerEffects(effects)
  switch (powerId) {
    case 'freeze': {
      const s = eff.freezeSeconds
      return {
        shortDesc: `+${s}s extras no cronômetro`,
        desc: `Adiciona +${s}s extras no cronômetro.`,
        badgeText: `+${s} ${pluralizePt(s, 'segundo adicionado', 'segundos adicionados')} e cronômetro congelado na arena!`,
      }
    }
    case 'turbo': {
      const h = eff.turboHits
      return {
        shortDesc: `2× energia por ${h} ${pluralizePt(h, 'acerto', 'acertos')}`,
        desc:
          h === 1
            ? 'Próximo acerto gera energia em dobro.'
            : `Próximos ${h} acertos geram energia em dobro.`,
        badgeText:
          h === 1
            ? 'Sobrecarga ativada — seu próximo acerto gera energia em dobro!'
            : `Sobrecarga ativada — seus próximos ${h} acertos geram energia em dobro!`,
      }
    }
    case 'eliminate': {
      const c = eff.eliminateCount
      return {
        shortDesc: `Remove ${c} ${pluralizePt(c, 'errada', 'erradas')}`,
        desc: `Elimina ${c} ${pluralizePt(c, 'alternativa incorreta', 'alternativas incorretas')}.`,
        badgeText: `Corte preciso eliminou ${c} ${pluralizePt(c, 'alternativa incorreta', 'alternativas incorretas')} da arena!`,
      }
    }
    case 'queima': {
      const pct = eff.supernovaBonusPct
      return {
        shortDesc: `+${pct}% pontos na questão`,
        desc: `+${pct}% de pontuação bônus nesta questão.`,
        heroTitle: `SUPERNOVA +${pct}%`,
        badgeText: `Explosão solar — +${pct}% de pontos bônus garantidos ao acertar!`,
      }
    }
    case 'aposta_maxima': {
      const pct = eff.apostaMaximaBonusPct
      const mult = formatBonusMultiplierLabel(pct)
      return {
        shortDesc: `${mult} pontos; errar zera combo e ⚡`,
        desc: `Risco total: +${pct}% de pontos (${mult}) se acertar; se errar, zera o combo e drena toda a energia. Incompatível com defesas.`,
        heroTitle: `APOSTA MÁXIMA ${mult}`,
        badgeText: `Risco total! Acerte para multiplicar (${mult} / +${pct}%) os pontos — errar zera combo e energia!`,
      }
    }
    case 'reflexo_relampago': {
      const pts = eff.reflexoPoints
      return {
        shortDesc: `Garante +${pts} pts de rapidez`,
        desc: `Bullet Time: trava o bônus máximo de rapidez (+${pts} pts) na questão, mesmo lendo com calma.`,
        badgeText: `Tempo dilatado! Bônus máximo de rapidez (+${pts} pts) travado para esta questão!`,
      }
    }
    case 'dupla_escolha': {
      const pct = eff.duplaEscolhaPct
      return {
        shortDesc: `Marque 2 opções • ${pct}% dos pontos`,
        desc: `Marque duas alternativas. Se uma estiver correta, receba ${pct}% dos pontos.`,
        badgeText: `Marque duas alternativas! Se uma estiver correta, você garante ${pct}% dos pontos!`,
      }
    }
    case 'bomba_relogio': {
      const t = eff.bombaRelogioTarget
      const pts = eff.bombaRelogioPoints
      return {
        shortDesc: `${t} acertos seguidos = +${pts} pts`,
        desc: `Acerte as próximas ${t} questões consecutivas (sem errar) e ganhe ${pts} pontos extras.`,
        kicker: `DETONAÇÃO • ${t} SEGUIDOS`,
        badgeText: `Contagem armada! Acerte ${t} questões consecutivas sem errar para detonar +${pts} pontos extras!`,
      }
    }
    default:
      return null
  }
}

export interface PassivePowerDynamicCopy {
  shortDesc: string
  description: string
  triggerLabel: string
  badgeText: string
}

export function getPassivePowerDynamicCopy(
  passiveId: PassivePowerId,
  effects?: Partial<PassivePowerEffectsConfig>
): PassivePowerDynamicCopy | null {
  const eff = normalizePassivePowerEffects(effects)
  switch (passiveId) {
    case 'zeus': {
      const n = eff.zeusStreakTarget
      return {
        shortDesc: `${n} ${pluralizePt(n, 'acerto seguido', 'acertos seguidos')} = próximo poder 0⚡`,
        description:
          n === 1
            ? 'A cada acerto NA PARTIDA, o próximo poder custa zero energia.'
            : `A cada ${n} acertos consecutivos NA PARTIDA, o próximo poder custa zero energia.`,
        triggerLabel: n === 1 ? 'A cada acerto' : `A cada ${n} acertos seguidos`,
        badgeText: `${n} ${pluralizePt(n, 'acerto consecutivo', 'acertos consecutivos')}! Seu próximo poder custará ZERO energia (0⚡)!`,
      }
    }
    case 'poseidon': {
      const n = eff.poseidonCorrectTarget
      return {
        shortDesc: `${n} ${pluralizePt(n, 'acerto', 'acertos')} = 1 poder aleatório grátis`,
        description:
          n === 1
            ? 'A cada acerto NA PARTIDA, recebe um poder aleatório gratuito.'
            : `A cada ${n} acertos NA PARTIDA, recebe um poder aleatório gratuito.`,
        triggerLabel: n === 1 ? 'A cada acerto' : `A cada ${n} acertos`,
        badgeText: `${n} ${pluralizePt(n, 'acerto alcançado', 'acertos alcançados')}! Você recebeu um poder aleatório gratuito!`,
      }
    }
    case 'fenix_passiva': {
      const n = eff.fenixWrongStreakTarget
      return {
        shortDesc: `Após ${n} ${pluralizePt(n, 'erro', 'erros seguidos')} = nova chance`,
        description:
          n === 1
            ? 'No primeiro erro, tem uma nova chance de responder a questão em cada partida.'
            : `Depois de ${n} erros consecutivos, tem uma nova chance de responder a questão em cada partida.`,
        triggerLabel: n === 1 ? 'Após 1 erro (1×/partida)' : `Após ${n} erros seguidos (1×/partida)`,
        badgeText: `Renascido das cinzas após ${n} ${pluralizePt(n, 'erro', 'erros seguidos')} — nova chance liberada!`,
      }
    }
    case 'dragao_ancestral': {
      const pct = eff.dragaoAncestralBonusPct
      return {
        shortDesc: `+${pct}% pontos com energia máxima`,
        description: `Recebe ${pct}% de pontos extras enquanto possuir energia máxima de cada partida.`,
        triggerLabel: 'Com energia máxima (5/5⚡)',
        badgeText: `Energia no máximo! Seus acertos agora recebem +${pct}% de pontos extras!`,
      }
    }
    case 'cronos': {
      const pct = eff.cronosTimeBonusPct
      return {
        shortDesc: `+${pct}% tempo em todas as questões`,
        description: `Acrescenta automaticamente ${pct}% ao tempo de todas as questões de cada partida.`,
        triggerLabel: 'Todas as questões da partida',
        badgeText: `Ampulheta expandida! +${pct}% de tempo adicionado em todas as questões!`,
      }
    }
    case 'midas': {
      const pct = eff.midasBonusPct
      return {
        shortDesc: `+${pct}% pontos e moedas na partida`,
        description: `Recebe ${pct}% de pontos extras e moedas durante toda a partida.`,
        triggerLabel: 'Toda a partida',
        badgeText: `Tudo vira ouro! +${pct}% em pontos e moedas durante toda a partida!`,
      }
    }
    case 'horus': {
      const n = eff.horusIntervalQuestions
      return {
        shortDesc: n === 1 ? 'Elimina 1 errada em toda questão' : `Elimina 1 errada a cada ${n} questões`,
        description:
          n === 1
            ? 'Elimina automaticamente uma alternativa incorreta em todas as questões da partida.'
            : `Elimina automaticamente uma alternativa incorreta a cada ${n} questões na partida.`,
        triggerLabel: n === 1 ? 'Todas as questões' : `A cada ${n} questões`,
        badgeText: 'Visão celeste ativada! Uma alternativa incorreta foi eliminada!',
      }
    }
    case 'thor': {
      const n = eff.thorCorrectTarget
      const e = eff.thorEnergyGain
      return {
        shortDesc: `${n} ${pluralizePt(n, 'acerto', 'acertos')} = descarga de +${e}⚡`,
        description: `A cada ${n} ${pluralizePt(n, 'acerto', 'acertos')}, recebe uma descarga de ${e} ${pluralizePt(e, 'energia', 'energias')} na partida.`,
        triggerLabel: n === 1 ? 'A cada acerto' : `A cada ${n} acertos`,
        badgeText: `${n} ${pluralizePt(n, 'acerto', 'acertos')}! O martelo descarregou +${e}⚡ de energia na arena!`,
      }
    }
    case 'aquiles': {
      const pct = eff.aquilesBonusPct
      return {
        shortDesc: `+${pct}% pontos até o 1º erro`,
        description: `Recebe ${pct}% de pontos adicionais até cometer o primeiro erro na partida.`,
        triggerLabel: 'Enquanto invicto na partida',
        badgeText: `Postura invicta! +${pct}% de pontos extras até o primeiro erro!`,
      }
    }
    case 'entidade_quantica': {
      const pct = eff.entidadeQuanticaChancePct
      return {
        shortDesc: `${pct}% de chance de dobrar pontos (2×)`,
        description: `A cada acerto, possui ${pct}% de chance de duplicar os pontos conquistados na partida.`,
        triggerLabel: `${pct}% por acerto`,
        badgeText: 'Efeito borboleta ativado! Pontos deste acerto DUPLICADOS (2×)!',
      }
    }
    case 'big_bang': {
      const acc = eff.bigBangMinAccuracyPct
      const e = eff.bigBangEnergyGain
      const pts = eff.bigBangBonusPoints
      return {
        shortDesc: `Metade com ≥${acc}% = +${e}⚡ e +${pts} pts`,
        description: `Ao alcançar metade da partida com pelo menos ${acc}% de acertos, recebe ${e} ${pluralizePt(e, 'energia', 'energias')} e ${pts} pontos.`,
        triggerLabel: `Metade da partida (≥${acc}%)`,
        badgeText: `Metade da partida com ≥${acc}% de precisão! +${e}⚡ e +${pts} pontos extras!`,
      }
    }
    case 'zero_absoluto': {
      const s = eff.zeroAbsolutoSeconds
      return {
        shortDesc: `Cronômetro congelado nos ${s}s iniciais`,
        description: `O cronômetro permanece congelado nos primeiros ${s} ${pluralizePt(s, 'segundo', 'segundos')} de todas as questões da partida.`,
        triggerLabel: `Primeiros ${s}s de cada questão`,
        badgeText: `Arena congelada! Os primeiros ${s}s de cada questão não gastam tempo!`,
      }
    }
    case 'kraken': {
      const n = eff.krakenCorrectTarget
      const charges = eff.krakenDiscountCharges
      const disc = eff.krakenDiscountEnergy
      return {
        shortDesc: `${n} ${pluralizePt(n, 'acerto', 'acertos')} = -${disc}⚡ nos próximos ${charges} poderes`,
        description: `A cada ${n} ${pluralizePt(n, 'acerto', 'acertos')}, reduz em ${disc} ${pluralizePt(disc, 'energia', 'energias')} o custo dos próximos ${charges} ${pluralizePt(charges, 'poder', 'poderes')} na partida.`,
        triggerLabel: n === 1 ? 'A cada acerto' : `A cada ${n} acertos`,
        badgeText: `${n} ${pluralizePt(n, 'acerto', 'acertos')}! Os próximos ${charges} ${pluralizePt(charges, 'poder custa', 'poderes custam')} -${disc}⚡ de energia!`,
      }
    }
    case 'merlin': {
      const n = eff.merlinDistinctPowersTarget
      return {
        shortDesc: `${n} ${pluralizePt(n, 'poder diferente', 'poderes diferentes')} = 1 poder grátis`,
        description: `A cada ${n} ${pluralizePt(n, 'poder diferente utilizado', 'poderes diferentes utilizados')} na partida, recebe um poder gratuito.`,
        triggerLabel: `A cada ${n} ${pluralizePt(n, 'poder distinto', 'poderes distintos')}`,
        badgeText: `${n} ${pluralizePt(n, 'poder distinto conjurado', 'poderes distintos conjurados')}! Você ganhou 1 poder gratuito!`,
      }
    }
    case 'tesouro_pirata': {
      const n = eff.tesouroPirataTarget
      return {
        shortDesc: `${n} acertos seguidos = Baú extra`,
        description: `Desbloqueie um baú de recompensas extra se acertar as próximas ${n} questões na partida.`,
        triggerLabel: `${n} primeiras questões certas`,
        badgeText: `${n}/${n} acertos conquistados! Seu Baú do Tesouro Pirata extra está pronto para abrir!`,
      }
    }
    default:
      return null
  }
}
