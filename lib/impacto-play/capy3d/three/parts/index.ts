import type { SlotBuilders } from '../types'
import { AURA } from './aura'
import { BACK } from './back'
import { BUDDY } from './buddy'
import { EARS } from './ears'
import { FACE } from './face'
import { HAIR } from './hair'
import { HAND } from './hand'
import { HATS } from './hats'
import { HATS_PREMIUM } from './hats_premium'
import { NECK } from './neck'
import { OUTFITS } from './outfits'

/** Registro de construtores de peças por slot. A pelagem (coat) é tratada em coats.ts. */
export const SLOT_BUILDERS: SlotBuilders = {
  hair: HAIR,
  hat: { ...HATS, ...HATS_PREMIUM },
  face: FACE,
  ears: EARS,
  neck: NECK,
  outfit: OUTFITS,
  back: BACK,
  hand: HAND,
  buddy: BUDDY,
  aura: AURA,
}
