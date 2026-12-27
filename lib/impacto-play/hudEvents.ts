export const PLAY_HUD_REFRESH_EVENT = 'impacto-play:refresh-hud'

export function notifyPlayHudRefresh(): void {
  if (typeof window === 'undefined') return
  window.dispatchEvent(new CustomEvent(PLAY_HUD_REFRESH_EVENT))
}
