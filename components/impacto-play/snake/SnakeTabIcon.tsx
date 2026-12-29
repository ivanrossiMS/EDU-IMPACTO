import React from 'react'
import { Gamepad2, Sparkles, Trophy, Users, Zap } from 'lucide-react'
import type { SnakeLobbyTab } from '@/lib/impacto-play/snake/lobbyTabs'

interface SnakeTabIconProps {
  tabId: SnakeLobbyTab
  size?: number
  className?: string
}

export const SnakeTabIcon: React.FC<SnakeTabIconProps> = ({
  tabId,
  size = 18,
  className,
}) => {
  switch (tabId) {
    case 'jogar':
      return <Gamepad2 size={size} className={className} aria-hidden="true" />
    case 'salas':
      return <Users size={size} className={className} aria-hidden="true" />
    case 'personalizar':
      return <Sparkles size={size} className={className} aria-hidden="true" />
    case 'poderes':
      return <Zap size={size} className={className} aria-hidden="true" />
    case 'missoes':
      return <Trophy size={size} className={className} aria-hidden="true" />
  }
}
