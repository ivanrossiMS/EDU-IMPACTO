"use client";

import React, { useState, useRef, useEffect, useMemo, useCallback } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import { 
  Check, ChevronDown, Calendar, Search, X, 
  Sparkles, Users, GraduationCap, Building2, 
  SlidersHorizontal, CheckCircle2, Minus, Layers
} from 'lucide-react'
import { compareTurmasBySerie } from '@/lib/studentTurmaUtils'

export interface TurmaOption {
  id: string
  nome: string
  categoria?: string
  badge?: string
}

interface TurmaDropdownProps {
  turmaOptions: TurmaOption[]
  selectedTurmaId: string
  setSelectedTurmaId: (id: string) => void
  selectedTurmaIds?: string[]
  setSelectedTurmaIds?: (ids: string[]) => void
  selectedTurmaName: string
  anosLetivos?: string[]
  selectedAno?: string
  setSelectedAno?: (ano: string) => void
  anoVigente?: string
  buttonStyle?: React.CSSProperties
  className?: string
  icon?: React.ReactNode
  allLabel?: string
}

export function TurmaDropdown({ 
  turmaOptions, 
  selectedTurmaId, 
  setSelectedTurmaId, 
  selectedTurmaIds,
  setSelectedTurmaIds,
  selectedTurmaName,
  anosLetivos = [], 
  selectedAno = 'todos', 
  setSelectedAno,
  anoVigente,
  buttonStyle, 
  className, 
  icon, 
  allLabel = 'Todos (Equipe e Turmas)'
}: TurmaDropdownProps) {
  const [isOpen, setIsOpen] = useState(false)
  const [searchTerm, setSearchTerm] = useState('')
  const [alignRight, setAlignRight] = useState(false)
  const dropdownRef = useRef<HTMLDivElement>(null)
  const triggerRef = useRef<HTMLButtonElement>(null)
  const searchInputRef = useRef<HTMLInputElement>(null)

  const isMultiSelect = Array.isArray(selectedTurmaIds) && typeof setSelectedTurmaIds === 'function'
  const activeIds = useMemo(
    () => (isMultiSelect ? selectedTurmaIds! : (selectedTurmaId && selectedTurmaId !== 'all' ? [selectedTurmaId] : [])),
    [isMultiSelect, selectedTurmaIds, selectedTurmaId]
  )
  const activeSet = useMemo(() => new Set(activeIds), [activeIds])
  const isFiltered = isMultiSelect ? activeIds.length > 0 : selectedTurmaId !== 'all'

  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (dropdownRef.current && !dropdownRef.current.contains(event.target as Node)) {
        setIsOpen(false)
        setSearchTerm('')
      }
    }
    document.addEventListener("mousedown", handleClickOutside)
    return () => document.removeEventListener("mousedown", handleClickOutside)
  }, [])

  useEffect(() => {
    if (!isOpen) return
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.stopPropagation()
        setIsOpen(false)
        setSearchTerm('')
        triggerRef.current?.focus()
      }
    }
    document.addEventListener('keydown', handleKeyDown)
    return () => document.removeEventListener('keydown', handleKeyDown)
  }, [isOpen])

  // Foco automático no input de busca ao abrir
  useEffect(() => {
    if (isOpen) {
      setTimeout(() => searchInputRef.current?.focus(), 150)
    } else {
      setSearchTerm('')
    }
  }, [isOpen])

  const handleToggleOpen = useCallback(() => {
    setIsOpen(prev => {
      const next = !prev
      if (next && typeof window !== 'undefined' && dropdownRef.current) {
        const rect = dropdownRef.current.getBoundingClientRect()
        const panelWidth = Math.min(390, window.innerWidth - 24)
        const overflowsRight = rect.left + panelWidth > window.innerWidth - 12
        const fitsLeftFromRightEdge = rect.right >= panelWidth + 12
        setAlignRight(overflowsRight && fitsLeftFromRightEdge)
      }
      return next
    })
  }, [])

  const getCategoryOrderWeight = (catName: string): number => {
    const lower = catName.toLowerCase().trim()
    if (lower === 'ei' || lower.includes('infantil') || lower.includes('bercario') || lower.includes('berçário') || lower.includes('maternal')) return 1
    if (lower === 'ef2' || lower.includes('fundamental ii') || lower.includes('fundamental 2') || lower.includes('fund 2') || lower.includes('fund. ii')) return 3
    if (lower === 'ef1' || lower.includes('fundamental i') || lower.includes('fundamental 1') || lower.includes('fund 1') || lower.includes('fund. i')) return 2
    if (lower === 'em' || lower.includes('medio') || lower.includes('médio')) return 4
    if (lower.includes('turma')) return 5
    if (lower.includes('grupo')) return 6
    if (lower.includes('equipe')) return 7
    return 8
  }

  // Todas as categorias disponíveis (sem filtro de busca) para os chips de seleção rápida de segmentos
  const allCategoryEntries = useMemo(() => {
    const map: Record<string, TurmaOption[]> = {}
    turmaOptions.forEach(t => {
      const cat = t.categoria || 'Outros'
      if (!map[cat]) map[cat] = []
      map[cat].push(t)
    })
    return Object.entries(map).sort(
      ([catA], [catB]) => getCategoryOrderWeight(catA) - getCategoryOrderWeight(catB)
    )
  }, [turmaOptions])

  // Filtragem pela busca
  const filteredOptions = useMemo(() => {
    if (!searchTerm.trim()) return turmaOptions
    const q = searchTerm.toLowerCase().trim()
    return turmaOptions.filter(o => 
      o.nome.toLowerCase().includes(q) || 
      (o.categoria && o.categoria.toLowerCase().includes(q)) ||
      (o.badge && o.badge.toLowerCase().includes(q))
    )
  }, [turmaOptions, searchTerm])

  // Agrupamento por categoria ordenado por série
  const groupsByCategory = useMemo(() => {
    const map: Record<string, TurmaOption[]> = {}
    filteredOptions.forEach(t => {
      const cat = t.categoria || 'Outros'
      if (!map[cat]) map[cat] = []
      map[cat].push(t)
    })
    // Ordenar turmas de cada categoria por série
    Object.keys(map).forEach(cat => {
      map[cat].sort(compareTurmasBySerie)
    })
    return map
  }, [filteredOptions])

  const clearSelection = useCallback(() => {
    if (isMultiSelect) {
      setSelectedTurmaIds!([])
    } else {
      setSelectedTurmaId('all')
    }
  }, [isMultiSelect, setSelectedTurmaIds, setSelectedTurmaId])

  const toggleCategoryItems = useCallback((items: TurmaOption[]) => {
    if (!isMultiSelect || items.length === 0) return
    const itemIds = items.map(i => i.id)
    const allSelected = itemIds.every(id => activeSet.has(id))
    if (allSelected) {
      const removeSet = new Set(itemIds)
      setSelectedTurmaIds!(activeIds.filter(id => !removeSet.has(id)))
    } else {
      const next = [...activeIds]
      itemIds.forEach(id => {
        if (!activeSet.has(id)) next.push(id)
      })
      setSelectedTurmaIds!(next)
    }
  }, [isMultiSelect, activeIds, activeSet, setSelectedTurmaIds])

  const toggleSingleItem = useCallback((id: string) => {
    if (!isMultiSelect) {
      setSelectedTurmaId(id)
      setIsOpen(false)
      return
    }
    if (activeSet.has(id)) {
      setSelectedTurmaIds!(activeIds.filter(existing => existing !== id))
    } else {
      setSelectedTurmaIds!([...activeIds, id])
    }
  }, [isMultiSelect, activeIds, activeSet, setSelectedTurmaId, setSelectedTurmaIds])

  // Determinar ícone da categoria
  const getCategoryMeta = (catName: string) => {
    const lower = catName.toLowerCase()
    if (lower.includes('equipe')) {
      return {
        icon: Building2,
        color: '#7c3aed',
        bg: 'rgba(124, 58, 237, 0.1)',
        border: 'rgba(124, 58, 237, 0.2)',
        label: 'Equipe Escolar'
      }
    }
    if (lower.includes('grupo')) {
      return {
        icon: Users,
        color: '#059669',
        bg: 'rgba(5, 150, 105, 0.1)',
        border: 'rgba(5, 150, 105, 0.2)',
        label: catName
      }
    }
    return {
      icon: GraduationCap,
      color: '#0284c7',
      bg: 'rgba(2, 132, 199, 0.1)',
      border: 'rgba(2, 132, 199, 0.2)',
      label: catName
    }
  }

  return (
    <div ref={dropdownRef} style={{ position: 'relative', display: 'inline-block', width: '100%' }}>
      {/* ─── BOTÃO PRINCIPAL ULTRA MODERNO ─── */}
      <button 
        ref={triggerRef}
        type="button"
        aria-expanded={isOpen}
        onClick={handleToggleOpen}
        className={className}
        style={{
          width: '100%',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 12,
          background: isFiltered 
            ? 'linear-gradient(135deg, rgba(238,242,255,0.95) 0%, rgba(245,243,255,0.95) 100%)'
            : 'rgba(255, 255, 255, 0.92)',
          backdropFilter: 'blur(12px)',
          border: isFiltered 
            ? '1.5px solid rgba(99, 102, 241, 0.45)' 
            : '1px solid rgba(226, 232, 240, 0.9)',
          padding: '8px 14px',
          borderRadius: '16px',
          color: '#1e293b',
          fontWeight: 600,
          fontSize: '13.5px',
          cursor: 'pointer',
          boxShadow: isFiltered
            ? '0 4px 20px -2px rgba(99, 102, 241, 0.18), 0 2px 6px -1px rgba(0,0,0,0.04)'
            : '0 4px 16px -2px rgba(15, 23, 42, 0.06), 0 1px 3px rgba(0,0,0,0.03)',
          transition: 'all 0.2s cubic-bezier(0.16, 1, 0.3, 1)',
          ...buttonStyle
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0, flex: 1, overflow: 'hidden' }}>
          {/* Badge Icon */}
          <div style={{
            width: 34,
            height: 34,
            borderRadius: '10px',
            background: isFiltered 
              ? 'linear-gradient(135deg, #4f46e5 0%, #7c3aed 100%)' 
              : 'linear-gradient(135deg, #f1f5f9 0%, #e2e8f0 100%)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            color: isFiltered ? '#ffffff' : '#6366f1',
            boxShadow: isFiltered ? '0 2px 8px rgba(79, 70, 229, 0.3)' : 'none',
            flexShrink: 0,
            transition: 'all 0.2s ease'
          }}>
            {icon || <SlidersHorizontal size={16} />}
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-start', minWidth: 0, textAlign: 'left', flex: 1, overflow: 'hidden' }}>
            <span style={{ 
              fontSize: '10px', 
              fontWeight: 800, 
              letterSpacing: '0.04em',
              textTransform: 'uppercase', 
              color: isFiltered ? '#4f46e5' : '#64748b',
              lineHeight: 1.2
            }}>
              {isFiltered ? 'Filtrado por' : 'Filtro de Exibição'}
            </span>
            <span style={{ 
              fontSize: '13.5px', 
              fontWeight: 700, 
              color: isFiltered ? '#1e1b4b' : '#0f172a',
              overflow: 'hidden', 
              textOverflow: 'ellipsis', 
              whiteSpace: 'nowrap',
              width: '100%',
              lineHeight: 1.3
            }}>
              {selectedTurmaName}
            </span>
          </div>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexShrink: 0, marginLeft: 8 }}>
          {/* Badge do Ano Ativo */}
          {selectedAno && selectedAno !== 'todos' && (
            <span style={{
              fontSize: '10.5px',
              fontWeight: 700,
              padding: '2px 7px',
              borderRadius: '8px',
              background: '#e0e7ff',
              color: '#3730a3',
              border: '1px solid #c7d2fe'
            }}>
              {selectedAno}
            </span>
          )}

          {/* Botão de Limpar Rápido */}
          {isFiltered && (
            <div
              role="button"
              tabIndex={0}
              onClick={(e) => {
                e.stopPropagation();
                clearSelection();
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  e.stopPropagation();
                  clearSelection();
                }
              }}
              title="Limpar filtro (Ver todos)"
              style={{
                width: 22,
                height: 22,
                borderRadius: '50%',
                background: 'rgba(99, 102, 241, 0.12)',
                color: '#4f46e5',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                cursor: 'pointer',
                transition: 'all 0.15s ease'
              }}
              onMouseEnter={e => {
                e.currentTarget.style.background = '#ef4444';
                e.currentTarget.style.color = '#ffffff';
              }}
              onMouseLeave={e => {
                e.currentTarget.style.background = 'rgba(99, 102, 241, 0.12)';
                e.currentTarget.style.color = '#4f46e5';
              }}
            >
              <X size={12} strokeWidth={2.5} />
            </div>
          )}

          <motion.div
            animate={{ rotate: isOpen ? 180 : 0 }}
            transition={{ duration: 0.2 }}
            style={{ display: 'flex', alignItems: 'center', color: '#64748b' }}
          >
            <ChevronDown size={16} />
          </motion.div>
        </div>
      </button>

      {/* ─── POPOVER FLUTUANTE ULTRA MODERNO ─── */}
      <AnimatePresence>
        {isOpen && (
          <motion.div
            initial={{ opacity: 0, y: -10, scale: 0.97 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -10, scale: 0.97 }}
            transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
            style={{
              position: 'absolute',
              top: 'calc(100% + 8px)',
              left: alignRight ? 'auto' : 0,
              right: alignRight ? 0 : 'auto',
              width: 'max(100%, 340px)',
              maxWidth: 'min(390px, calc(100vw - 24px))',
              background: '#ffffff',
              borderRadius: '20px',
              border: '1px solid rgba(226, 232, 240, 0.9)',
              boxShadow: '0 20px 50px -10px rgba(15, 23, 42, 0.18), 0 0 0 1px rgba(0,0,0,0.03)',
              zIndex: 1000,
              overflow: 'hidden',
              display: 'flex',
              flexDirection: 'column'
            }}
          >
            {/* ─── SELETOR DE ANO LETIVO EM PILLS / TABS ─── */}
            {anosLetivos && anosLetivos.length > 0 && setSelectedAno && (
              <div style={{ 
                padding: '14px 16px 12px 16px', 
                background: 'linear-gradient(180deg, #f8fafc 0%, #ffffff 100%)',
                borderBottom: '1px solid #f1f5f9'
              }}>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                    <Calendar size={13} color="#6366f1" />
                    <span style={{ fontSize: '11px', fontWeight: 800, color: '#475569', letterSpacing: '0.05em', textTransform: 'uppercase' }}>
                      Ano Letivo
                    </span>
                  </div>
                  {anoVigente && (
                    <span style={{ 
                      fontSize: '10px', 
                      fontWeight: 700, 
                      color: '#059669', 
                      background: '#ecfdf5', 
                      border: '1px solid #a7f3d0',
                      padding: '1px 6px', 
                      borderRadius: '6px',
                      display: 'flex',
                      alignItems: 'center',
                      gap: 3
                    }}>
                      <span style={{ width: 5, height: 5, borderRadius: '50%', background: '#10b981', display: 'inline-block' }} />
                      Vigente: {anoVigente}
                    </span>
                  )}
                </div>

                {/* Abas horizontais de Anos */}
                <div style={{ 
                  display: 'flex', 
                  alignItems: 'center', 
                  gap: 6, 
                  overflowX: 'auto', 
                  paddingBottom: 2,
                  scrollbarWidth: 'none'
                }}>
                  <button
                    type="button"
                    onClick={() => { setSelectedAno('todos'); clearSelection(); }}
                    style={{
                      padding: '5px 11px',
                      borderRadius: '10px',
                      fontSize: '11.5px',
                      fontWeight: selectedAno === 'todos' ? 800 : 600,
                      border: selectedAno === 'todos' ? '1px solid #4f46e5' : '1px solid #e2e8f0',
                      background: selectedAno === 'todos' ? 'linear-gradient(135deg, #4f46e5 0%, #6366f1 100%)' : '#ffffff',
                      color: selectedAno === 'todos' ? '#ffffff' : '#64748b',
                      cursor: 'pointer',
                      whiteSpace: 'nowrap',
                      boxShadow: selectedAno === 'todos' ? '0 2px 8px rgba(79, 70, 229, 0.25)' : 'none',
                      transition: 'all 0.15s ease'
                    }}
                  >
                    Todos os Anos
                  </button>

                  {anosLetivos.map(ano => {
                    const isVigente = ano === anoVigente
                    const isSelected = selectedAno === ano
                    return (
                      <button
                        key={ano}
                        type="button"
                        onClick={() => { setSelectedAno(ano); clearSelection(); }}
                        style={{
                          padding: '5px 11px',
                          borderRadius: '10px',
                          fontSize: '11.5px',
                          fontWeight: isSelected ? 800 : 600,
                          border: isSelected ? '1px solid #4f46e5' : '1px solid #e2e8f0',
                          background: isSelected 
                            ? 'linear-gradient(135deg, #4f46e5 0%, #6366f1 100%)' 
                            : '#ffffff',
                          color: isSelected ? '#ffffff' : '#475569',
                          cursor: 'pointer',
                          whiteSpace: 'nowrap',
                          display: 'flex',
                          alignItems: 'center',
                          gap: 4,
                          boxShadow: isSelected ? '0 2px 8px rgba(79, 70, 229, 0.25)' : 'none',
                          transition: 'all 0.15s ease'
                        }}
                      >
                        {isVigente && (
                          <span style={{ 
                            width: 6, 
                            height: 6, 
                            borderRadius: '50%', 
                            background: isSelected ? '#34d399' : '#10b981' 
                          }} />
                        )}
                        <span>{ano}</span>
                      </button>
                    )
                  })}
                </div>
              </div>
            )}

            {/* ─── CAMPO DE BUSCA RÁPIDA ─── */}
            <div style={{ padding: '8px 12px', borderBottom: '1px solid #f1f5f9' }}>
              <div style={{
                display: 'flex',
                alignItems: 'center',
                gap: 8,
                background: '#f8fafc',
                border: '1px solid #e2e8f0',
                borderRadius: '10px',
                padding: '6px 10px'
              }}>
                <Search size={14} color="#94a3b8" />
                <input
                  ref={searchInputRef}
                  type="text"
                  placeholder="Buscar grupo ou turma..."
                  value={searchTerm}
                  onChange={e => setSearchTerm(e.target.value)}
                  style={{
                    border: 'none',
                    background: 'transparent',
                    outline: 'none',
                    fontSize: '12.5px',
                    color: '#1e293b',
                    width: '100%',
                    fontWeight: 500
                  }}
                />
                {searchTerm && (
                  <button
                    type="button"
                    onClick={() => setSearchTerm('')}
                    style={{ border: 'none', background: 'transparent', cursor: 'pointer', padding: 0, color: '#94a3b8' }}
                  >
                    <X size={13} />
                  </button>
                )}
              </div>
            </div>

            {/* ─── SELEÇÃO RÁPIDA DE SEGMENTOS (MULTI-SELECT) ─── */}
            {isMultiSelect && !searchTerm && allCategoryEntries.length >= 2 && (
              <div style={{
                padding: '10px 12px',
                background: '#f8fafc',
                borderBottom: '1px solid #f1f5f9',
                display: 'flex',
                flexDirection: 'column',
                gap: 7
              }}>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
                    <Layers size={12} color="#6366f1" />
                    <span style={{ fontSize: '10.5px', fontWeight: 800, color: '#475569', letterSpacing: '0.05em', textTransform: 'uppercase' }}>
                      Selecionar Segmentos
                    </span>
                  </div>
                  {activeIds.length > 0 && (
                    <span style={{ fontSize: '10.5px', fontWeight: 700, color: '#4f46e5' }}>
                      {activeIds.length} {activeIds.length === 1 ? 'selecionada' : 'selecionadas'}
                    </span>
                  )}
                </div>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                  {allCategoryEntries.map(([catName, catItems]) => {
                    const meta = getCategoryMeta(catName)
                    const selectedInCat = catItems.filter(i => activeSet.has(i.id)).length
                    const allSelectedInCat = catItems.length > 0 && selectedInCat === catItems.length
                    const someSelectedInCat = selectedInCat > 0 && selectedInCat < catItems.length

                    return (
                      <button
                        key={`seg-chip-${catName}`}
                        type="button"
                        role="checkbox"
                        aria-checked={allSelectedInCat ? true : someSelectedInCat ? 'mixed' : false}
                        onClick={() => toggleCategoryItems(catItems)}
                        style={{
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: 5,
                          padding: '5px 9px',
                          borderRadius: '10px',
                          fontSize: '11.5px',
                          fontWeight: allSelectedInCat || someSelectedInCat ? 700 : 600,
                          cursor: 'pointer',
                          border: allSelectedInCat
                            ? `1px solid ${meta.color}`
                            : someSelectedInCat
                              ? `1px solid ${meta.color}`
                              : '1px solid #e2e8f0',
                          background: allSelectedInCat
                            ? meta.color
                            : someSelectedInCat
                              ? meta.bg
                              : '#ffffff',
                          color: allSelectedInCat
                            ? '#ffffff'
                            : someSelectedInCat
                              ? meta.color
                              : '#475569',
                          boxShadow: allSelectedInCat ? '0 2px 8px rgba(15, 23, 42, 0.14)' : 'none',
                          transition: 'all 0.15s ease'
                        }}
                      >
                        <span style={{
                          width: 14,
                          height: 14,
                          borderRadius: 4,
                          display: 'inline-flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          background: allSelectedInCat
                            ? 'rgba(255,255,255,0.22)'
                            : someSelectedInCat
                              ? meta.color
                              : '#f1f5f9',
                          color: allSelectedInCat || someSelectedInCat ? '#ffffff' : '#94a3b8',
                          flexShrink: 0
                        }}>
                          {allSelectedInCat ? <Check size={10} strokeWidth={3} /> : someSelectedInCat ? <Minus size={10} strokeWidth={3} /> : null}
                        </span>
                        <span>{catName}</span>
                        <span style={{
                          fontSize: '10px',
                          opacity: allSelectedInCat ? 0.9 : 0.75,
                          fontWeight: 700
                        }}>
                          {someSelectedInCat ? `${selectedInCat}/${catItems.length}` : catItems.length}
                        </span>
                      </button>
                    )
                  })}
                </div>
              </div>
            )}

            {/* ─── LISTA COM SCROLL ─── */}
            <div style={{ 
              maxHeight: '340px', 
              overflowY: 'auto', 
              padding: '6px',
              display: 'flex', 
              flexDirection: 'column', 
              gap: 4 
            }}>
              {/* Opção Global: "Todos (Equipe e Turmas)" */}
              {!searchTerm && (
                <button
                  type="button"
                  onClick={() => { clearSelection(); setIsOpen(false); }}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    width: '100%',
                    padding: '10px 12px',
                    border: !isFiltered ? '1px solid #c7d2fe' : '1px solid transparent',
                    background: !isFiltered ? '#eef2ff' : 'transparent',
                    color: !isFiltered ? '#4f46e5' : '#1e293b',
                    borderRadius: '12px',
                    cursor: 'pointer',
                    textAlign: 'left',
                    fontSize: '13.5px',
                    fontWeight: !isFiltered ? 800 : 600,
                    transition: 'all 0.15s ease'
                  }}
                  onMouseEnter={e => { if (isFiltered) e.currentTarget.style.background = '#f8fafc' }}
                  onMouseLeave={e => { if (isFiltered) e.currentTarget.style.background = 'transparent' }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                    <div style={{
                      width: 28,
                      height: 28,
                      borderRadius: '8px',
                      background: !isFiltered ? 'linear-gradient(135deg, #4f46e5 0%, #7c3aed 100%)' : '#f1f5f9',
                      color: !isFiltered ? '#ffffff' : '#6366f1',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center'
                    }}>
                      <Sparkles size={14} />
                    </div>
                    <span>{allLabel}</span>
                  </div>
                  {!isFiltered && <CheckCircle2 size={16} color="#4f46e5" />}
                </button>
              )}

              {/* Categorias e Itens */}
              {Object.keys(groupsByCategory).length > 0 ? (
                Object.entries(groupsByCategory)
                  .sort(([catA], [catB]) => getCategoryOrderWeight(catA) - getCategoryOrderWeight(catB))
                  .map(([catName, items]) => {
                  const meta = getCategoryMeta(catName)
                  const CatIcon = meta.icon
                  const selectedInCat = items.filter(t => activeSet.has(t.id)).length
                  const allSelectedInCat = items.length > 0 && selectedInCat === items.length
                  const someSelectedInCat = selectedInCat > 0 && selectedInCat < items.length

                  return (
                    <div key={catName} style={{ display: 'flex', flexDirection: 'column', gap: 2, marginTop: 4 }}>
                      {/* Header da Categoria (Clicável no modo multi-select para selecionar todo o segmento) */}
                      {isMultiSelect ? (
                        <button
                          type="button"
                          role="checkbox"
                          aria-checked={allSelectedInCat ? true : someSelectedInCat ? 'mixed' : false}
                          onClick={() => toggleCategoryItems(items)}
                          title={allSelectedInCat ? `Desmarcar todas de ${catName}` : `Selecionar todas de ${catName}`}
                          style={{
                            width: '100%',
                            padding: '8px 10px 6px 10px',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'space-between',
                            border: 'none',
                            borderTop: '1px solid #f1f5f9',
                            background: allSelectedInCat ? meta.bg : 'transparent',
                            borderRadius: '10px',
                            cursor: 'pointer',
                            transition: 'background 0.15s ease',
                            textAlign: 'left'
                          }}
                          onMouseEnter={e => { if (!allSelectedInCat) e.currentTarget.style.background = '#f8fafc' }}
                          onMouseLeave={e => { if (!allSelectedInCat) e.currentTarget.style.background = 'transparent' }}
                        >
                          <div style={{ display: 'flex', alignItems: 'center', gap: 7, minWidth: 0 }}>
                            <span style={{
                              width: 16,
                              height: 16,
                              borderRadius: 5,
                              border: allSelectedInCat || someSelectedInCat ? `1.5px solid ${meta.color}` : '1.5px solid #cbd5e1',
                              background: allSelectedInCat ? meta.color : someSelectedInCat ? meta.bg : '#ffffff',
                              color: allSelectedInCat ? '#ffffff' : meta.color,
                              display: 'inline-flex',
                              alignItems: 'center',
                              justifyContent: 'center',
                              flexShrink: 0,
                              transition: 'all 0.15s ease'
                            }}>
                              {allSelectedInCat ? <Check size={11} strokeWidth={3} /> : someSelectedInCat ? <Minus size={11} strokeWidth={3} /> : null}
                            </span>
                            <CatIcon size={13} color={meta.color} />
                            <span style={{
                              fontSize: '11px',
                              fontWeight: 800,
                              textTransform: 'uppercase',
                              letterSpacing: '0.04em',
                              color: meta.color,
                              overflow: 'hidden',
                              textOverflow: 'ellipsis',
                              whiteSpace: 'nowrap'
                            }}>
                              {catName}
                            </span>
                          </div>
                          <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexShrink: 0 }}>
                            <span style={{
                              fontSize: '10px',
                              fontWeight: 700,
                              color: allSelectedInCat ? meta.color : '#94a3b8'
                            }}>
                              {allSelectedInCat ? 'Selecionado' : 'Selecionar tudo'}
                            </span>
                            <span style={{ 
                              fontSize: '10.5px', 
                              background: meta.bg, 
                              color: meta.color, 
                              border: `1px solid ${meta.border}`,
                              padding: '1px 6px', 
                              borderRadius: '8px', 
                              fontWeight: 700 
                            }}>
                              {someSelectedInCat ? `${selectedInCat}/${items.length}` : items.length}
                            </span>
                          </div>
                        </button>
                      ) : (
                        <div style={{
                          padding: '8px 10px 4px 10px',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          borderTop: '1px solid #f1f5f9'
                        }}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                            <CatIcon size={13} color={meta.color} />
                            <span style={{
                              fontSize: '11px',
                              fontWeight: 800,
                              textTransform: 'uppercase',
                              letterSpacing: '0.04em',
                              color: meta.color
                            }}>
                              {catName}
                            </span>
                          </div>
                          <span style={{ 
                            fontSize: '10.5px', 
                            background: meta.bg, 
                            color: meta.color, 
                            border: `1px solid ${meta.border}`,
                            padding: '1px 6px', 
                            borderRadius: '8px', 
                            fontWeight: 700 
                          }}>
                            {items.length}
                          </span>
                        </div>
                      )}

                      {/* Itens da Categoria */}
                      {items.map(t => {
                        const isSelected = activeSet.has(t.id)
                        return (
                          <button
                            key={t.id}
                            type="button"
                            role={isMultiSelect ? 'checkbox' : undefined}
                            aria-checked={isMultiSelect ? isSelected : undefined}
                            onClick={() => toggleSingleItem(t.id)}
                            style={{
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'space-between',
                              width: '100%',
                              padding: '8px 10px',
                              border: isSelected ? '1px solid #c7d2fe' : '1px solid transparent',
                              background: isSelected ? '#eef2ff' : 'transparent',
                              color: isSelected ? '#4f46e5' : '#334155',
                              borderRadius: '10px',
                              cursor: 'pointer',
                              textAlign: 'left',
                              fontSize: '13px',
                              fontWeight: isSelected ? 700 : 500,
                              transition: 'all 0.15s ease'
                            }}
                            onMouseEnter={e => { if (!isSelected) e.currentTarget.style.background = '#f8fafc' }}
                            onMouseLeave={e => { if (!isSelected) e.currentTarget.style.background = 'transparent' }}
                          >
                            <span style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0 }}>
                              {isMultiSelect && (
                                <span style={{
                                  width: 15,
                                  height: 15,
                                  borderRadius: 5,
                                  border: isSelected ? '1.5px solid #4f46e5' : '1.5px solid #cbd5e1',
                                  background: isSelected ? '#4f46e5' : '#ffffff',
                                  color: '#ffffff',
                                  display: 'inline-flex',
                                  alignItems: 'center',
                                  justifyContent: 'center',
                                  flexShrink: 0,
                                  transition: 'all 0.15s ease'
                                }}>
                                  {isSelected && <Check size={10} strokeWidth={3} />}
                                </span>
                              )}
                              <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                                {t.nome}
                              </span>
                              {t.badge && (
                                <span style={{
                                  fontSize: '9.5px',
                                  padding: '1px 5px',
                                  borderRadius: '6px',
                                  background: 'rgba(124, 58, 237, 0.1)',
                                  color: '#7c3aed',
                                  fontWeight: 700,
                                  flexShrink: 0
                                }}>
                                  {t.badge}
                                </span>
                              )}
                            </span>
                            {!isMultiSelect && isSelected && <Check size={14} color="#4f46e5" strokeWidth={2.5} />}
                          </button>
                        )
                      })}
                    </div>
                  )
                })
              ) : (
                <div style={{ padding: '24px 16px', textAlign: 'center', color: '#94a3b8', fontSize: '12.5px' }}>
                  {searchTerm ? 'Nenhum resultado para a busca' : 'Nenhuma opção disponível para este ano'}
                </div>
              )}
            </div>

            {/* ─── RODAPÉ DE AÇÃO (MULTI-SELECT) ─── */}
            {isMultiSelect && (
              <div style={{
                padding: '10px 12px',
                borderTop: '1px solid #f1f5f9',
                background: '#f8fafc',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 8
              }}>
                <span style={{ fontSize: '11.5px', color: '#64748b', fontWeight: 600 }}>
                  {activeIds.length === 0
                    ? 'Exibindo todas as opções'
                    : `${activeIds.length} ${activeIds.length === 1 ? 'selecionada' : 'selecionadas'}`}
                </span>
                <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                  {activeIds.length > 0 && (
                    <button
                      type="button"
                      onClick={() => clearSelection()}
                      style={{
                        padding: '5px 10px',
                        borderRadius: '9px',
                        border: '1px solid #e2e8f0',
                        background: '#ffffff',
                        color: '#475569',
                        fontSize: '11.5px',
                        fontWeight: 700,
                        cursor: 'pointer'
                      }}
                    >
                      Limpar
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setIsOpen(false)}
                    style={{
                      padding: '5px 12px',
                      borderRadius: '9px',
                      border: 'none',
                      background: 'linear-gradient(135deg, #4f46e5 0%, #6366f1 100%)',
                      color: '#ffffff',
                      fontSize: '11.5px',
                      fontWeight: 700,
                      cursor: 'pointer',
                      boxShadow: '0 2px 6px rgba(79, 70, 229, 0.25)'
                    }}
                  >
                    Aplicar
                  </button>
                </div>
              </div>
            )}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}

