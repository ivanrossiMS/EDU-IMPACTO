'use client'
import { useAgendaDigital } from '@/lib/agendaDigitalContext'
import { useSelectedStudent } from '@/lib/selectedStudentContext'
import { useData } from '@/lib/dataContext'
import { useState, useMemo, useEffect, useRef } from 'react'
import { useApp } from '@/lib/context'
import { useParams, useSearchParams } from 'next/navigation'
import { 
  GraduationCap, Download, ChevronRight, ChevronDown, TrendingUp, TrendingDown, 
  AlertCircle, FileText, BarChart2, Sparkles, AlertTriangle, CheckCircle2, AlertOctagon,
  Calculator, Loader2
} from 'lucide-react'
import { EmptyStateCard } from '../../components/EmptyStateCard'
import { BoletimImageModal } from '../../components/BoletimImageModal'
import { generateBoletimImage, type GeneratedBoletimImage } from '../../components/boletimImageGenerator'
import { toast } from 'sonner'
import { useApiQuery } from '@/hooks/useApi'
import { useQueryClient } from '@tanstack/react-query'
import { useAgendaRealtime } from '@/hooks/useAgendaRealtime'
import {
  parseNotaValor,
  calcularDiagnosticoPedagogico,
  arredondarMediaImpacto,
  calcularMediaAnualDisciplina,
} from '@/lib/notasEngine'
import {
  DisciplinaBimestreCard,
  DisciplinaAnualCard,
  DisciplinaNotaCardStyles,
} from '../../components/DisciplinaNotaCard'

export default function ADNotasPage({ params }: { params: any }) {
  const { adConfig } = useAgendaDigital();
  const isNotasRestricted = adConfig?.permissoes?.visualizarNotas === false;

  const { aluno } = useSelectedStudent()
  const { currentUser } = useApp()
  const { turmas = [] } = useData()
  const paramsHook = useParams<{ slug: string }>()
  const targetAlunoId = aluno?.id || paramsHook?.slug || (params as any)?.slug || ''
  const searchParams = useSearchParams()
  const queryItemId = searchParams?.get('id') || searchParams?.get('boletim_id') || searchParams?.get('item_id')
  const hasAutoSelectedRef = useRef(false)

  // Fetch real data in parallel with profile loading
  const { data: responseData, isLoading } = useApiQuery<any>(
    ['boletins', targetAlunoId],
    `/api/boletins?aluno_id=${targetAlunoId}`,
    undefined,
    { enabled: !!targetAlunoId && !isNotasRestricted }
  )

  const queryClient = useQueryClient()

  useAgendaRealtime({
    table: 'boletins',
    toastConfig: {
      enabled: true,
      insertMessage: (doc) => `Nova nota lançada no boletim!`,
      updateMessage: (doc) => `Nota atualizada!`,
      icon: <FileText size={18} color="#3b82f6" />
    },
    onInsert: () => {
      queryClient.invalidateQueries({ queryKey: ['boletins', targetAlunoId] })
    },
    onUpdate: () => {
      queryClient.invalidateQueries({ queryKey: ['boletins', targetAlunoId] })
    },
    onDelete: () => {
      queryClient.invalidateQueries({ queryKey: ['boletins', targetAlunoId] })
    }
  });

  const turmaNameLookup = useMemo(() => {
    const map = new Map<string, string>();
    for (const t of turmas) {
      if (!t?.nome) continue;
      if (t.id != null) map.set(String(t.id), t.nome);
      if (t.codigo != null) map.set(String(t.codigo), t.nome);
      map.set(String(t.nome), t.nome);
    }
    return map;
  }, [turmas]);

  // Extrair anos disponíveis de todos os boletins
  const todosBoletins = useMemo(() => {
    return (responseData?.data || []).map((b: any) => {
      let dados: any = {};
      if (typeof b.dados === 'string') {
        try { dados = JSON.parse(b.dados); } catch { dados = {}; }
      } else {
        dados = b.dados || {};
      }
      const ano = dados.ano || new Date(b.created_at).getFullYear().toString();
      const turmaRef = b.turma_id || b.turma;
      const nomeTurma = b.turmaNome || (turmaRef != null ? turmaNameLookup.get(String(turmaRef)) : undefined) || b.turma || 'Sem Turma';

      return { ...b, parsedDados: dados, anoStr: String(ano), nomeTurma };
    });
  }, [responseData, turmaNameLookup]);

  const anosDisponiveis = useMemo(() => {
    const anos = todosBoletins.map((b: any) => b.anoStr);
    const unicos = Array.from(new Set(anos)).sort((a: any, b: any) => b.localeCompare(a));
    if (unicos.length === 0) {
       unicos.push(new Date().getFullYear().toString());
    }
    return unicos as string[];
  }, [todosBoletins]);

  const turmasPorAno = useMemo(() => {
    const map = new Map<string, string[]>();
    for (const ano of anosDisponiveis) {
      const set = new Set<string>();
      for (const b of todosBoletins) {
        if (b.anoStr === ano && b.nomeTurma) set.add(b.nomeTurma);
      }
      map.set(ano, Array.from(set).sort());
    }
    return map;
  }, [anosDisponiveis, todosBoletins]);

  const [selectedYear, setSelectedYear] = useState<string>('');

  useEffect(() => {
    if (anosDisponiveis.length > 0 && !selectedYear) {
      setSelectedYear(anosDisponiveis[0] as string);
    }
  }, [anosDisponiveis, selectedYear]);

  // Boletins do ano selecionado
  const boletins = useMemo(() => {
    if (!selectedYear) return [];
    return todosBoletins.filter((b: any) => b.anoStr === selectedYear);
  }, [todosBoletins, selectedYear]);


  const turmasDisponiveis = useMemo(() => {
    if (!boletins.length) return [];
    const nomes = boletins.map((b: any) => b.nomeTurma);
    return Array.from(new Set(nomes)).sort();
  }, [boletins]);

  const [selectedTurma, setSelectedTurma] = useState<string>('');

  // Informações da turma atual decompostas e elegantes para layout ultra-moderno sem quebra de linha
  const turmaFormatada = useMemo(() => {
    const rawTurma = (selectedTurma || '').trim();
    if (!rawTurma) {
      return { nome: 'Turma', turno: '', ano: selectedYear || '' };
    }

    // Separa partes como "4º ANO A - MATUTINO - 2026" ou "9º ANO B - VESPERTINO"
    const rawParts = rawTurma.split(/\s*[-/|•·]\s*/).map(p => p.trim()).filter(Boolean);
    let nome = rawParts[0] || rawTurma;
    let turno = '';
    let ano = selectedYear || '';

    for (let i = 1; i < rawParts.length; i++) {
      const p = rawParts[i];
      if (/^\d{4}$/.test(p)) {
        if (!ano) ano = p;
      } else if (/^(matutino|vespertino|noturno|integral|manhã|manha|tarde|noite)$/i.test(p)) {
        turno = p.charAt(0).toUpperCase() + p.slice(1).toLowerCase();
      } else if (!turno) {
        turno = p.charAt(0).toUpperCase() + p.slice(1).toLowerCase();
      }
    }

    return { nome, turno, ano };
  }, [selectedTurma, selectedYear]);

  useEffect(() => {
    if (turmasDisponiveis.length > 0 && !selectedTurma) {
      setSelectedTurma(turmasDisponiveis[0] as string);
    } else if (turmasDisponiveis.length > 0 && !turmasDisponiveis.includes(selectedTurma)) {
      setSelectedTurma(turmasDisponiveis[0] as string);
    }
  }, [turmasDisponiveis, selectedTurma]);

  // Auto-selecionar ano, turma e bimestre a partir da notificação push (?id=...)
  useEffect(() => {
    if (!queryItemId || hasAutoSelectedRef.current || todosBoletins.length === 0) return;

    const rawTarget = String(queryItemId).trim();
    const target = todosBoletins.find((b: any) => String(b.id) === rawTarget);

    if (target) {
      hasAutoSelectedRef.current = true;
      if (target.anoStr && target.anoStr !== selectedYear) {
        setSelectedYear(target.anoStr);
      }
      if (target.nomeTurma && target.nomeTurma !== selectedTurma) {
        setSelectedTurma(target.nomeTurma);
      }
      setSelectedBimestreId(target.id);
    }
  }, [queryItemId, todosBoletins, selectedYear, selectedTurma]);

  // Extract periods (bimestres) available for selected Turma
  const bimestresDisponiveis = useMemo(() => {
    if (!boletins.length || !selectedTurma) return []
    
    const boletinsTurma = boletins.filter((b: any) => b.nomeTurma === selectedTurma);
    const sorted = [...boletinsTurma].sort((a: any, b: any) => new Date(b.created_at || 0).getTime() - new Date(a.created_at || 0).getTime())
    
    const res = [];
    for (const b of sorted) {
      const match = (b.parsedDados?.bimestre || '').match(/(\d+)/)
      const bimNum = match ? parseInt(match[1], 10) : 0
      res.push({ id: b.id, nome: b.parsedDados.bimestre, dados: b.parsedDados, originalTitle: b.parsedDados.bimestre, nomeTurma: b.nomeTurma, bimNum })
    }

    return res.sort((a: any, b: any) => (a.bimNum && b.bimNum) ? a.bimNum - b.bimNum : a.originalTitle.localeCompare(b.originalTitle))
  }, [boletins, selectedTurma])

  const [selectedBimestreId, setSelectedBimestreId] = useState<string | null>(queryItemId ? null : 'media_anual')

  // Auto-select "Média Anual" por padrão ao carregar (ou o bimestre específico via ?id=...)
  useEffect(() => {
    if (bimestresDisponiveis.length > 0) {
      if (queryItemId) {
        const target = bimestresDisponiveis.find((b: any) => String(b.id) === String(queryItemId))
        if (target) {
          if (selectedBimestreId !== target.id) setSelectedBimestreId(target.id)
          return
        }
      }
      const exists = selectedBimestreId === 'media_anual' || bimestresDisponiveis.some(b => b.id === selectedBimestreId)
      if (!selectedBimestreId || !exists) {
        setSelectedBimestreId('media_anual')
      }
    }
  }, [bimestresDisponiveis, selectedBimestreId, queryItemId])

  const isMediaAnual = selectedBimestreId === 'media_anual'

  const totalBimestresLancados = useMemo(() => {
    const seen = new Set<number>()
    bimestresDisponiveis.forEach((b: any) => {
      if (b.bimNum > 0) seen.add(b.bimNum)
    })
    return seen.size
  }, [bimestresDisponiveis])

  // Cálculo da Média Anual de todas as disciplinas com base nos bimestres lançados
  const disciplinasAnuais = useMemo(() => {
    if (!isMediaAnual || !boletins.length || bimestresDisponiveis.length === 0) return []

    const discMap = new Map<string, {
      nome: string
      bimesters: {
        bimNum: number
        bimNome: string
        valorStr: string
        valorNum: number
        lancado: boolean
        avm?: any
        avb?: any
        simulado?: any
        bonus?: any
        rec?: any
      }[]
    }>()

    const seenBims = new Set<number>()
    const uniqueBims = bimestresDisponiveis.filter((b: any) => {
      if (seenBims.has(b.bimNum)) return false
      seenBims.add(b.bimNum)
      return true
    })

    for (const b of uniqueBims) {
      const discList = b.dados?.disciplinas || []
      for (const d of discList) {
        if (!d.nome) continue
        const normKey = d.nome.trim().toUpperCase()
        if (!discMap.has(normKey)) {
          discMap.set(normKey, {
            nome: d.nome.trim(),
            bimesters: []
          })
        }

        const entry = discMap.get(normKey)!
        // Prioriza a média final do bimestre (mediaF) com fallback para mediaG
        const rawVal = d.mediaF && d.mediaF !== '---' ? d.mediaF : (d.mediaG || '')
        const strVal = String(rawVal).trim()
        const isLancado = strVal !== '' && strVal !== '---' && strVal !== '-'
        const num = parseNotaValor(strVal)

        entry.bimesters.push({
          bimNum: b.bimNum,
          bimNome: b.nome,
          valorStr: isLancado ? strVal : '—',
          valorNum: num,
          lancado: isLancado,
          avm: d.avm,
          avb: d.avb,
          simulado: d.simulado,
          bonus: d.pntBonu || d.bonus,
          rec: d.rec
        })
      }
    }

    const list: any[] = []
    discMap.forEach((entry) => {
      const sortedBims = [...entry.bimesters].sort((a, b) => a.bimNum - b.bimNum)
      const lancados = sortedBims.filter(b => b.lancado)

      const calculo = calcularMediaAnualDisciplina(sortedBims)

      list.push({
        nome: entry.nome,
        bimesters: sortedBims,
        lancadosCount: lancados.length,
        totalBims: uniqueBims.length,
        mediaFNum: calculo.mediaFNum,
        mediaAnualFormatada: calculo.mediaAnualFormatada,
        isPassed: calculo.mediaFNum >= 7.0,
        calculoDetalhes: calculo
      })
    })

    return list.sort((a, b) => a.nome.localeCompare(b.nome))
  }, [isMediaAnual, boletins, bimestresDisponiveis])

  const disciplinasAnuaisAbaixo = useMemo(() => {
    return disciplinasAnuais.filter(d => d.mediaFNum < 7.0)
  }, [disciplinasAnuais])

  const mediaGlobalAnual = useMemo(() => {
    if (!disciplinasAnuais.length) return 0
    const sum = disciplinasAnuais.reduce((acc, curr) => acc + curr.mediaFNum, 0)
    const avg = sum / disciplinasAnuais.length
    return isNaN(avg) ? 0 : arredondarMediaImpacto(avg)
  }, [disciplinasAnuais])

  const diagnosticoAnual = useMemo(() => {
    if (!disciplinasAnuais.length) return null
    return calcularDiagnosticoPedagogico(mediaGlobalAnual, disciplinasAnuaisAbaixo.length, disciplinasAnuais.length)
  }, [disciplinasAnuais, mediaGlobalAnual, disciplinasAnuaisAbaixo])

  useEffect(() => {
    if (!aluno?.id || boletins.length === 0) return;

    const currentReaderId = currentUser?.id;
    if (!currentReaderId) return;

    const sp = new URLSearchParams(window.location.search);
    if (sp.get('espelhar_responsavel') || sp.get('espelhar_aluno') === 'true') return;

    // Reutiliza parsedDados já extraído em todosBoletins (zero JSON.parse repetido)
    const unreadIds = boletins
      .filter((b: any) => {
        const dados = b.parsedDados || (typeof b.dados === 'string' ? (() => { try { return JSON.parse(b.dados) } catch { return {} } })() : (b.dados || {}));
        const leituras = b.leituras || dados.leituras || {};
        return !leituras[currentReaderId];
      })
      .map((b: any) => b.id);

    if (unreadIds.length > 0) {
      fetch('/api/agenda/notificacoes/marcar-lido', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          tipo: 'nota',
          ids: unreadIds,
          alunoId: aluno.id
        })
      })
      .then(res => {
        if (res.ok) {
          window.dispatchEvent(new CustomEvent('agenda-digital:unread-updated'))
        }
      })
      .catch(err => console.error('Failed to mark notas as read:', err));
    }
  }, [boletins, aluno?.id, currentUser?.id]);

  const boletimAtual = useMemo(() => {
    if (!selectedBimestreId) return null
    return bimestresDisponiveis.find((b: any) => b.id === selectedBimestreId)
  }, [selectedBimestreId, bimestresDisponiveis])

  const disciplinas = useMemo(() => {
    if (!boletimAtual || !boletimAtual.dados || !boletimAtual.dados.disciplinas) return []
    return boletimAtual.dados.disciplinas.map((d: any) => {
      const val = String(d.mediaF && d.mediaF !== '---' ? d.mediaF : (d.mediaG || '')).trim()
      const num = parseNotaValor(val)
      return {
        ...d,
        mediaFNum: num
      }
    })
  }, [boletimAtual])

  const disciplinasAbaixo = useMemo(() => {
    return disciplinas.filter((d: any) => d.mediaFNum < 7.0)
  }, [disciplinas])

  const mediaGlobal = useMemo(() => {
     if (!disciplinas.length) return 0
     const sum = disciplinas.reduce((acc: number, curr: any) => acc + curr.mediaFNum, 0)
     return parseFloat((sum / disciplinas.length).toFixed(1))
  }, [disciplinas])

  const diagnostico = useMemo(() => {
    if (!disciplinas.length) return null
    return calcularDiagnosticoPedagogico(mediaGlobal, disciplinasAbaixo.length, disciplinas.length)
  }, [mediaGlobal, disciplinasAbaixo, disciplinas])

  const isAcima = mediaGlobal >= 7.0

  const [boletimImageModalOpen, setBoletimImageModalOpen] = useState(false)
  const [boletimImageData, setBoletimImageData] = useState<GeneratedBoletimImage | null>(null)
  const [isGeneratingBoletimImage, setIsGeneratingBoletimImage] = useState(false)

  const handleExportBoletim = async () => {
    const isMobile =
      typeof window !== 'undefined' &&
      (window.innerWidth <= 768 ||
        window.matchMedia?.('(max-width: 768px)').matches ||
        /Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini|Mobile/i.test(navigator.userAgent || '') ||
        Boolean((window as any).Capacitor?.isNativePlatform?.()))

    if (!isMobile) {
      window.print()
      return
    }

    if (isMediaAnual && disciplinasAnuais.length === 0) {
      toast.error('Não há notas lançadas para gerar a imagem da média anual.')
      return
    }
    if (!isMediaAnual && (!boletimAtual || disciplinas.length === 0)) {
      toast.error('Não há notas neste bimestre para gerar a imagem do boletim.')
      return
    }

    setBoletimImageModalOpen(true)
    setIsGeneratingBoletimImage(true)

    try {
      const respNome = currentUser?.nome || (aluno as any)?.responsavel || ''
      const generated = await generateBoletimImage({
        aluno: {
          id: aluno?.id,
          nome: aluno?.nome,
          foto: aluno?.foto,
          matricula: aluno?.matricula || (aluno as any)?.codigo,
        },
        responsavelNome: respNome,
        turmaNome: turmaFormatada.nome || selectedTurma,
        turno: turmaFormatada.turno,
        anoLetivo: turmaFormatada.ano || selectedYear || new Date().getFullYear().toString(),
        isMediaAnual,
        periodoTitulo: isMediaAnual ? 'Média Anual' : (boletimAtual?.originalTitle || 'Boletim'),
        totalBimestresLancados,
        mediaGlobal: isMediaAnual ? mediaGlobalAnual : mediaGlobal,
        diagnostico: isMediaAnual ? diagnosticoAnual : diagnostico,
        disciplinasBimestre: disciplinas,
        disciplinasAnuais,
      })
      setBoletimImageData(generated)
    } catch (err) {
      console.error('Erro ao gerar imagem do boletim:', err)
      toast.error('Erro ao preparar a imagem do boletim. Tente novamente.')
      setBoletimImageModalOpen(false)
    } finally {
      setIsGeneratingBoletimImage(false)
    }
  }

  if (isNotasRestricted) {
    return (
      <div style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', minHeight: '60vh', padding: 24 }}>
        <EmptyStateCard
          title="Acesso Restrito"
          description="A visualização de boletim e notas está desativada para a sua conta ou suspensa temporariamente pela coordenação pedagógica. Para mais informações, entre em contato com a secretaria."
          icon={<AlertCircle size={48} style={{ color: '#ef4444', opacity: 0.8 }} />}
        />
      </div>
    );
  }

  if (!aluno) return null

  if (isLoading) {
    return (
      <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', minHeight: '60vh', gap: 16 }}>
        <div className="spinner" style={{ width: 40, height: 40, border: '4px solid rgba(37,99,235,0.1)', borderTopColor: '#2563eb', borderRadius: '50%', animation: 'spin 1s linear infinite' }} />
        <span style={{ color: '#64748b', fontSize: 15, fontWeight: 500 }}>Buscando notas do aluno...</span>
        <style>{`@keyframes spin { to { transform: rotate(360deg); } }`}</style>
      </div>
    )
  }

  if (boletins.length === 0) {
    return (
      <div style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', minHeight: '60vh', padding: 24 }}>
        <div
          style={{
            background: 'linear-gradient(145deg, #ffffff 0%, #f8fafc 100%)',
            padding: '80px 40px',
            borderRadius: 32,
            textAlign: 'center',
            border: '1px solid rgba(226, 232, 240, 0.85)',
            boxShadow: '0 16px 32px rgba(15, 23, 42, 0.04)',
            position: 'relative',
            overflow: 'hidden',
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            maxWidth: 500,
            animation: 'adFadeIn 0.25s ease'
          }}
        >
          <div
            style={{
              width: 80,
              height: 80,
              borderRadius: '50%',
              background: 'linear-gradient(135deg, #eff6ff 0%, #dbeafe 100%)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              marginBottom: 24,
              position: 'relative',
              zIndex: 1,
              boxShadow: '0 8px 20px rgba(59, 130, 246, 0.14)'
            }}
          >
            <GraduationCap size={40} color="#2563eb" strokeWidth={1.5} />
            <div
              style={{ position: 'absolute', inset: -10, border: '1px dashed rgba(59, 130, 246, 0.3)', borderRadius: '50%' }}
            />
            <div
              style={{ position: 'absolute', top: -4, right: -4, background: '#fff', borderRadius: '50%', padding: 4, boxShadow: '0 2px 8px rgba(0,0,0,0.1)' }}
            >
              <Sparkles size={16} color="#3b82f6" />
            </div>
          </div>

          <h3
            style={{ fontSize: 24, fontWeight: 800, color: '#0f172a', marginBottom: 12, letterSpacing: '-0.02em', position: 'relative', zIndex: 1 }}
          >
            Nenhum Boletim
          </h3>

          <p
            style={{ fontSize: 15, color: '#64748b', lineHeight: 1.6, margin: 0, maxWidth: 400, position: 'relative', zIndex: 1 }}
          >
            Ainda não há notas ou boletins lançados para este aluno no sistema. Novas avaliações aparecerão aqui automaticamente.
          </p>
        </div>
      </div>
    )
  }

  return (
    <div style={{ animation: 'adFadeIn 0.25s ease' }}>
          <div className="no-print" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16, flexWrap: 'wrap', gap: 16 }}>
        <h2 style={{ fontSize: 24, fontWeight: 800, fontFamily: 'Outfit, sans-serif', margin: 0, color: '#0f172a', letterSpacing: '-0.02em' }}>Boletim e Notas</h2>
      </div>

      {/* Filters Card Ultra Modern */}
      <div className="no-print ad-boletim-filters" style={{
        background: 'linear-gradient(180deg, rgba(255, 255, 255, 0.98) 0%, rgba(248, 250, 252, 0.96) 100%)',
        border: '1.5px solid rgba(226, 232, 240, 0.85)',
        borderRadius: 22,
        padding: '14px',
        marginBottom: 20,
        boxShadow: '0 8px 24px -6px rgba(15, 23, 42, 0.06), 0 4px 10px rgba(0, 0, 0, 0.02)',
        position: 'relative'
      }}>
        {/* Top Row: Turma Selector + Download PDF Button */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 12 }}>
          <div style={{ position: 'relative', flex: 1, minWidth: 0 }}>
            <select 
              value={`${selectedYear}|${selectedTurma}`}
              onChange={(e) => {
                const [ano, turma] = e.target.value.split('|');
                setSelectedYear(ano);
                setSelectedTurma(turma);
              }}
              style={{ 
                position: 'absolute', 
                top: 0, 
                left: 0, 
                width: '100%', 
                height: '100%', 
                opacity: 0, 
                cursor: 'pointer', 
                zIndex: 10,
                WebkitAppearance: 'none'
              }}
              title="Trocar Turma / Ano Letivo"
            >
              {anosDisponiveis.map((ano: string) => (
                 <optgroup key={ano} label={`Ano Letivo: ${ano}`}>
                   {(turmasPorAno.get(ano) || []).map((turma: string) => (
                      <option key={`${ano}|${turma}`} value={`${ano}|${turma}`}>
                        {turma.includes(ano) ? turma : `${turma} • ${ano}`}
                      </option>
                   ))}
                 </optgroup>
              ))}
            </select>

            <div style={{ 
              display: 'flex', 
              alignItems: 'center', 
              justifyContent: 'space-between', 
              background: '#ffffff', 
              border: '1.5px solid #e2e8f0', 
              borderRadius: 16, 
              padding: '6px 10px 6px 8px', 
              boxShadow: '0 2px 8px rgba(15, 23, 42, 0.04), inset 0 1px 0 rgba(255,255,255,0.9)',
              height: 46,
              boxSizing: 'border-box',
              minWidth: 0,
              gap: 8,
              transition: 'all 0.2s ease'
            }}>
              {/* Left: Icon + Content */}
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0, flex: 1, overflow: 'hidden' }}>
                <div style={{ 
                  width: 32, 
                  height: 32, 
                  borderRadius: 10, 
                  background: 'linear-gradient(135deg, #eff6ff 0%, #dbeafe 100%)', 
                  border: '1px solid #bfdbfe',
                  display: 'flex', 
                  alignItems: 'center', 
                  justifyContent: 'center', 
                  color: '#2563eb', 
                  flexShrink: 0,
                  boxShadow: '0 2px 4px rgba(37,99,235,0.08)'
                }}>
                  <GraduationCap size={16} strokeWidth={2.4} />
                </div>
                
                <div style={{ 
                  display: 'flex', 
                  alignItems: 'center', 
                  gap: 6, 
                  minWidth: 0, 
                  flex: 1, 
                  whiteSpace: 'nowrap', 
                  overflow: 'hidden' 
                }}>
                  <span style={{ 
                    fontSize: 13.5, 
                    fontWeight: 800, 
                    color: '#0f172a', 
                    fontFamily: 'Outfit, sans-serif',
                    whiteSpace: 'nowrap', 
                    overflow: 'hidden', 
                    textOverflow: 'ellipsis',
                    letterSpacing: '-0.01em',
                    minWidth: 0
                  }} title={turmaFormatada.nome}>
                    {turmaFormatada.nome}
                  </span>

                  {turmaFormatada.turno && (
                    <span className="ad-turno-badge" style={{ 
                      fontSize: 10.5, 
                      fontWeight: 700, 
                      color: '#475569', 
                      background: '#f1f5f9', 
                      border: '1px solid #e2e8f0', 
                      padding: '2px 7px', 
                      borderRadius: 6, 
                      whiteSpace: 'nowrap', 
                      flexShrink: 0,
                      letterSpacing: '0.01em'
                    }}>
                      {turmaFormatada.turno}
                    </span>
                  )}

                  {turmaFormatada.ano && (
                    <span style={{ 
                      fontSize: 10.5, 
                      fontWeight: 800, 
                      color: '#2563eb', 
                      background: '#eff6ff', 
                      border: '1px solid #bfdbfe', 
                      padding: '2px 7px', 
                      borderRadius: 6, 
                      whiteSpace: 'nowrap', 
                      flexShrink: 0,
                      letterSpacing: '0.02em'
                    }}>
                      {turmaFormatada.ano}
                    </span>
                  )}
                </div>
              </div>

              {/* Right: Chevron */}
              <div style={{ 
                display: 'flex', 
                alignItems: 'center', 
                justifyContent: 'center', 
                color: '#94a3b8', 
                flexShrink: 0 
              }}>
                <ChevronDown size={15} strokeWidth={2.5} />
              </div>
            </div>
          </div>
          
          {/* Action Download / Salvar Imagem no Celular ou Imprimir PDF no Desktop */}
          <button 
            type="button"
            onClick={handleExportBoletim} 
            disabled={isGeneratingBoletimImage}
            style={{ 
              display: 'flex', 
              alignItems: 'center', 
              justifyContent: 'center',
              gap: 6, 
              height: 46,
              padding: '0 14px',
              background: '#ffffff', 
              border: '1.5px solid #e2e8f0', 
              color: '#0f172a', 
              fontWeight: 700, 
              fontSize: 13,
              borderRadius: 16,
              boxShadow: '0 2px 8px rgba(15, 23, 42, 0.04), inset 0 1px 0 rgba(255,255,255,0.9)',
              cursor: isGeneratingBoletimImage ? 'wait' : 'pointer',
              flexShrink: 0,
              boxSizing: 'border-box',
              transition: 'all 0.2s cubic-bezier(0.4, 0, 0.2, 1)'
            }} 
            title="Salvar ou Compartilhar Boletim"
          >
            {isGeneratingBoletimImage ? (
              <Loader2 size={16} color="#2563eb" style={{ animation: 'spin 1s linear infinite' }} />
            ) : (
              <Download size={16} color="#2563eb" strokeWidth={2.4} />
            )}
            <span className="hide-on-mobile" style={{ whiteSpace: 'nowrap' }}>PDF</span>
          </button>
        </div>

        {/* Bimestres Segmented Control */}
        {bimestresDisponiveis.length > 0 && (
          <div
            className="ad-bimestres-tablist"
            role="tablist"
            aria-label="Períodos do boletim"
            onKeyDown={(e) => {
              const keys = ['ArrowLeft', 'ArrowRight', 'Home', 'End'];
              if (!keys.includes(e.key)) return;
              const tabs = Array.from(e.currentTarget.querySelectorAll<HTMLButtonElement>('[role="tab"]'));
              const currentIdx = tabs.indexOf(e.target as HTMLButtonElement);
              if (currentIdx === -1 || tabs.length === 0) return;
              e.preventDefault();
              let nextIdx = currentIdx;
              if (e.key === 'ArrowRight') nextIdx = (currentIdx + 1) % tabs.length;
              else if (e.key === 'ArrowLeft') nextIdx = (currentIdx - 1 + tabs.length) % tabs.length;
              else if (e.key === 'Home') nextIdx = 0;
              else if (e.key === 'End') nextIdx = tabs.length - 1;
              const targetTab = tabs[nextIdx];
              const nextId = targetTab?.dataset.tabId;
              if (nextId) {
                setSelectedBimestreId(nextId);
                targetTab.focus();
              }
            }}
          >
            {/* Botão Média Anual - Antes dos bimestres */}
            <button
              type="button"
              role="tab"
              data-tab-id="media_anual"
              aria-selected={isMediaAnual}
              tabIndex={isMediaAnual ? 0 : -1}
              className={`ad-bimestre-tab ad-bimestre-tab--anual${isMediaAnual ? ' is-selected' : ''}`}
              onClick={() => setSelectedBimestreId('media_anual')}
              title="Calcular e visualizar a média anual das disciplinas com base nos bimestres lançados"
            >
              <Calculator size={13.5} strokeWidth={2.4} className="ad-bimestre-anual-icon" aria-hidden="true" />
              <span>Média Anual</span>
            </button>

            {bimestresDisponiveis.map((b: any) => {
              const isSelected = selectedBimestreId === b.id;
              return (
                <button
                  key={b.id}
                  type="button"
                  role="tab"
                  data-tab-id={b.id}
                  aria-selected={isSelected}
                  tabIndex={isSelected ? 0 : -1}
                  className={`ad-bimestre-tab${isSelected ? ' is-selected' : ''}`}
                  onClick={() => setSelectedBimestreId(b.id)}
                >
                  {b.nome.replace('Bimestre', 'Bim')}
                </button>
              );
            })}
          </div>
        )}
      </div>

      <div>
        {isMediaAnual ? (
          disciplinasAnuais.length === 0 ? (
            <div style={{
              background: '#fff',
              borderRadius: 24,
              padding: '60px 20px',
              border: '1px solid #e2e8f0',
              textAlign: 'center',
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              justifyContent: 'center',
              gap: 12
            }}>
              <div style={{ width: 56, height: 56, borderRadius: '50%', background: '#eff6ff', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                <Calculator size={28} color="#2563eb" />
              </div>
              <h3 style={{ fontSize: 18, fontWeight: 800, margin: 0, color: '#0f172a' }}>
                Nenhum bimestre lançado para cálculo
              </h3>
              <p style={{ fontSize: 14, color: '#64748b', margin: 0, maxWidth: 360 }}>
                Ainda não há notas bimestrais lançadas para computar a média anual.
              </p>
            </div>
          ) : (
            <div className="print-main-wrapper" style={{ display: 'flex', flexDirection: 'column', gap: 24, marginBottom: 32 }}>
              {/* Card Resumo Global Anual */}
              <div
                className="print-global-card"
                style={{
                  padding: '16px 20px',
                  background: diagnosticoAnual?.cardBg || 'linear-gradient(135deg, #ffffff 0%, #eff6ff 100%)',
                  color: '#0f172a',
                  borderRadius: 20,
                  border: `1px solid ${diagnosticoAnual?.cardBorder || '#e0e7ff'}`,
                  position: 'relative',
                  overflow: 'hidden',
                  boxShadow: '0 4px 16px rgba(0,0,0,0.03)',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 12,
                  animation: 'adFadeIn 0.2s ease'
                }}
              >

                {/* Top Row: Média Global à esquerda + Card de Rendimento à direita (sempre lado a lado) */}
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, position: 'relative' }}>
                  <div style={{ minWidth: 0, flex: 1 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 7, marginBottom: 4 }}>
                      <div style={{ width: 26, height: 26, borderRadius: 8, background: diagnosticoAnual?.iconBg || '#dbeafe', color: diagnosticoAnual?.iconColor || '#2563eb', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                        <Calculator size={14} />
                      </div>
                      <div style={{ fontWeight: 800, textTransform: 'uppercase', letterSpacing: 0.8, fontSize: 11, color: '#64748b' }}>
                        Média Global Anual
                      </div>
                    </div>

                    <div style={{ display: 'flex', alignItems: 'baseline', gap: 8 }}>
                      <div className="print-media-value" style={{ fontSize: 44, fontWeight: 900, fontFamily: 'Outfit, sans-serif', lineHeight: 1, color: diagnosticoAnual?.valueColor || '#1e3a8a', letterSpacing: '-1px' }}>
                        {mediaGlobalAnual.toFixed(1)}
                      </div>
                      <div style={{ fontSize: 13, color: '#64748b', fontWeight: 600 }}>
                        / 10.0
                      </div>
                    </div>
                  </div>

                  {/* Card de Rendimento (ao lado da Média Global) */}
                  <div style={{
                    padding: '8px 14px',
                    background: '#ffffff',
                    borderRadius: 14,
                    display: 'flex',
                    flexDirection: 'column',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: 3,
                    border: `1px solid ${diagnosticoAnual?.badgeBorder || 'rgba(0,0,0,0.06)'}`,
                    boxShadow: '0 2px 10px rgba(0,0,0,0.04)',
                    flexShrink: 0,
                    textAlign: 'center'
                  }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
                      {diagnosticoAnual?.tipo === 'adequado' ? (
                        <TrendingUp size={16} color={diagnosticoAnual.badgeColor} />
                      ) : diagnosticoAnual?.tipo === 'insuficiente' ? (
                        <TrendingDown size={16} color={diagnosticoAnual.badgeColor} />
                      ) : diagnosticoAnual?.tipo === 'critico' ? (
                        <AlertOctagon size={16} color={diagnosticoAnual.badgeColor} />
                      ) : (
                        <AlertTriangle size={16} color={diagnosticoAnual?.badgeColor || '#d97706'} />
                      )}
                      <span style={{ fontSize: 12, fontWeight: 800, color: diagnosticoAnual?.badgeColor || '#059669', whiteSpace: 'nowrap' }}>
                        {diagnosticoAnual?.badgeText}
                      </span>
                    </div>
                    <span style={{ fontSize: 10, fontWeight: 600, color: '#64748b', whiteSpace: 'nowrap' }}>
                      {disciplinasAnuaisAbaixo.length === 0
                        ? '100% na média'
                        : `${disciplinasAnuaisAbaixo.length} disc. < 7.0`}
                    </span>
                  </div>
                </div>

                {/* Linha Inferior: Metadados do período e turma */}
                <div style={{
                  fontSize: 11.5,
                  color: '#64748b',
                  fontWeight: 500,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  flexWrap: 'wrap',
                  gap: 4,
                  paddingTop: 8,
                  borderTop: '1px solid rgba(0,0,0,0.05)',
                  position: 'relative'
                }}>
                  <span>
                    Média acumulada dos {totalBimestresLancados} {totalBimestresLancados === 1 ? 'bimestre lançado' : 'bimestres lançados'}
                  </span>
                  {selectedTurma && (
                    <span style={{ fontWeight: 600, color: '#475569' }}>
                      Turma: {selectedTurma}
                    </span>
                  )}
                </div>
              </div>


              {/* Tabela de Disciplinas Anuais */}
              <div className="print-disciplinas-wrapper" style={{ background: '#fff', borderRadius: 24, padding: '24px', border: '1px solid #e2e8f0', boxShadow: '0 4px 20px rgba(0,0,0,0.03)' }}>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 24, flexWrap: 'wrap', gap: 12 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                    <div style={{ width: 32, height: 32, borderRadius: 8, background: '#eff6ff', color: '#2563eb', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                      <BarChart2 size={16} />
                    </div>
                    <h3 style={{ fontSize: 18, fontWeight: 800, margin: 0, color: '#0f172a' }}>
                      Rendimento por Disciplina ({disciplinasAnuais.length})
                    </h3>
                  </div>
                  <span style={{ fontSize: 12, fontWeight: 700, color: '#64748b' }}>
                    Base: {totalBimestresLancados} {totalBimestresLancados === 1 ? 'bimestre lançado' : 'bimestres lançados'}
                  </span>
                </div>

                <div className="print-disciplinas-grid" style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(min(100%, 310px), 1fr))', gap: 16 }}>
                  {disciplinasAnuais.map((d: any, i: number) => (
                    <DisciplinaAnualCard
                      key={d.nome}
                      disciplina={d}
                      index={i}
                      printClass="print-disciplina-item"
                    />
                  ))}
                </div>
              </div>
            </div>
          )
        ) : (
          boletimAtual && (
            <div className="print-main-wrapper" style={{ display: 'flex', flexDirection: 'column', gap: 24, marginBottom: 32 }}>
              {/* Card Resumo Global com Diagnóstico Pedagógico */}
              <div
                className="print-global-card"
                style={{ 
                  padding: '16px 20px', 
                  background: diagnostico?.cardBg || 'linear-gradient(135deg, #ffffff 0%, #eff6ff 100%)', 
                  color: '#0f172a', 
                  borderRadius: 20, 
                  border: `1px solid ${diagnostico?.cardBorder || '#e0e7ff'}`, 
                  position: 'relative', 
                  overflow: 'hidden', 
                  boxShadow: '0 4px 16px rgba(0,0,0,0.03)',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 12,
                  animation: 'adFadeIn 0.2s ease'
                }}
              >
                
                {/* Top Row: Média Global à esquerda + Card de Rendimento à direita (sempre lado a lado) */}
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, position: 'relative' }}>
                  <div style={{ minWidth: 0, flex: 1 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 7, marginBottom: 4 }}>
                      <div style={{ width: 26, height: 26, borderRadius: 8, background: diagnostico?.iconBg || '#dbeafe', color: diagnostico?.iconColor || '#2563eb', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                        <GraduationCap size={14} />
                      </div>
                      <div style={{ fontWeight: 800, textTransform: 'uppercase', letterSpacing: 0.8, fontSize: 11, color: '#64748b' }}>
                        Média Global
                      </div>
                    </div>
                    
                    <div style={{ display: 'flex', alignItems: 'baseline', gap: 8 }}>
                      <div className="print-media-value" style={{ fontSize: 44, fontWeight: 900, fontFamily: 'Outfit, sans-serif', lineHeight: 1, color: diagnostico?.valueColor || '#1e3a8a', letterSpacing: '-1px' }}>
                        {mediaGlobal.toFixed(1)}
                      </div>
                      <div style={{ fontSize: 13, color: '#64748b', fontWeight: 600 }}>
                        / 10.0
                      </div>
                    </div>
                  </div>

                  {/* Card de Rendimento (ao lado da Média Global) */}
                  <div style={{
                    padding: '8px 14px',
                    background: '#ffffff',
                    borderRadius: 14,
                    display: 'flex',
                    flexDirection: 'column',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: 3,
                    border: `1px solid ${diagnostico?.badgeBorder || 'rgba(0,0,0,0.06)'}`,
                    boxShadow: '0 2px 10px rgba(0,0,0,0.04)',
                    flexShrink: 0,
                    textAlign: 'center'
                  }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
                      {diagnostico?.tipo === 'adequado' ? (
                        <TrendingUp size={16} color={diagnostico.badgeColor} />
                      ) : diagnostico?.tipo === 'insuficiente' ? (
                        <TrendingDown size={16} color={diagnostico.badgeColor} />
                      ) : diagnostico?.tipo === 'critico' ? (
                        <AlertOctagon size={16} color={diagnostico.badgeColor} />
                      ) : (
                        <AlertTriangle size={16} color={diagnostico?.badgeColor || '#d97706'} />
                      )}
                      <span style={{ fontSize: 12, fontWeight: 800, color: diagnostico?.badgeColor || '#059669', whiteSpace: 'nowrap' }}>
                        {diagnostico?.badgeText}
                      </span>
                    </div>
                    <span style={{ fontSize: 10, fontWeight: 600, color: '#64748b', whiteSpace: 'nowrap' }}>
                      {disciplinasAbaixo.length === 0
                        ? '100% na média'
                        : `${disciplinasAbaixo.length} disc. < 7.0`}
                    </span>
                  </div>
                </div>

                {/* Linha Inferior: Metadados */}
                <div style={{
                  fontSize: 11.5,
                  color: '#64748b',
                  fontWeight: 500,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  flexWrap: 'wrap',
                  gap: 4,
                  paddingTop: 8,
                  borderTop: '1px solid rgba(0,0,0,0.05)',
                  position: 'relative'
                }}>
                  <span>
                    Referente ao {boletimAtual.originalTitle} {boletimAtual.dados.ano ? `de ${boletimAtual.dados.ano}` : ''}
                  </span>
                  {boletimAtual.nomeTurma && (
                    <span style={{ fontWeight: 600, color: '#475569' }}>
                      Turma: {boletimAtual.nomeTurma}
                    </span>
                  )}
                </div>
              </div>

          {/* Tabela de Disciplinas Modernizada */}
          <div className="print-disciplinas-wrapper" style={{ background: '#fff', borderRadius: 24, padding: '24px', border: '1px solid #e2e8f0', boxShadow: '0 4px 20px rgba(0,0,0,0.03)' }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 24, flexWrap: 'wrap', gap: 12 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                <div style={{ width: 32, height: 32, borderRadius: 8, background: '#f8fafc', color: '#2563eb', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                  <BarChart2 size={16} />
                </div>
                <h3 style={{ fontSize: 18, fontWeight: 800, margin: 0, color: '#0f172a' }}>
                  Rendimento por Disciplina ({disciplinas.length})
                </h3>
              </div>
            </div>
            
            <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
              <div
                className="print-disciplinas-grid"
                style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(min(100%, 310px), 1fr))', gap: 16 }}
              >
                {disciplinas.map((d: any, i: number) => (
                  <DisciplinaBimestreCard
                    key={`${selectedBimestreId}-${d.nome}-${i}`}
                    disciplina={d}
                    index={i}
                    printClass="print-disciplina-item"
                  />
                ))}
              </div>
            </div>
          </div>
        </div>
      ))}
      </div>
      
      <style dangerouslySetInnerHTML={{__html:`
        .ad-boletim-filters {
          container: ad-boletim-filters / inline-size;
        }
        .ad-bimestres-tablist {
          display: flex;
          gap: 4px;
          background: rgba(241, 245, 249, 0.85);
          border: 1px solid rgba(226, 232, 240, 0.8);
          padding: 4px;
          border-radius: 14px;
          overflow-x: auto;
          scrollbar-width: none;
          -webkit-overflow-scrolling: touch;
          align-items: center;
          box-shadow: inset 0 1px 2px rgba(0, 0, 0, 0.03);
          width: 100%;
          box-sizing: border-box;
          min-width: 0;
        }
        .ad-bimestres-tablist::-webkit-scrollbar {
          display: none;
        }
        .ad-bimestre-tab {
          flex: 1 1 0%;
          min-width: 0;
          min-block-size: 36px;
          padding: 8px 6px;
          border-radius: 10px;
          border: none;
          font-weight: 700;
          font-size: 12.5px;
          white-space: nowrap;
          transition: all 0.25s cubic-bezier(0.4, 0, 0.2, 1);
          cursor: pointer;
          display: inline-flex;
          align-items: center;
          justify-content: center;
          gap: 5px;
          line-height: 1.15;
          box-sizing: border-box;
          background: transparent;
          color: #64748b;
          box-shadow: none;
        }
        .ad-bimestre-tab--anual {
          flex: 1.4 1 auto;
          padding: 8px 10px;
        }
        .ad-bimestre-tab.is-selected {
          background: linear-gradient(135deg, #2563eb 0%, #1d4ed8 100%);
          color: #ffffff;
          box-shadow: 0 4px 12px rgba(37, 99, 235, 0.28), 0 1px 3px rgba(37, 99, 235, 0.16);
        }
        .ad-bimestre-anual-icon {
          flex-shrink: 0;
        }
        @media (pointer: coarse) {
          .ad-bimestre-tab {
            min-block-size: 40px;
          }
        }
        @container ad-boletim-filters (max-width: 440px) {
          .ad-bimestres-tablist {
            gap: 2px;
            padding: 3px;
          }
          .ad-bimestre-tab {
            padding: 8px 2px;
            font-size: clamp(10.5px, 3.35cqi, 12.5px);
            gap: 3px;
            border-radius: 9px;
          }
          .ad-bimestre-tab--anual {
            flex: 0 0 auto;
            padding: 8px 7px;
          }
          .ad-bimestre-anual-icon {
            width: 12px;
            height: 12px;
          }
        }
        @container ad-boletim-filters (max-width: 280px) {
          .ad-bimestre-tab {
            font-size: 10px;
            padding: 8px 2px;
          }
          .ad-bimestre-tab--anual {
            padding: 8px 6px;
          }
          .ad-bimestre-anual-icon {
            display: none;
          }
        }
        @media (max-width: 480px) {
          .hide-on-mobile { display: none; }
        }
        @media (max-width: 360px) {
          .ad-turno-badge { display: none !important; }
        }
        @media print {
          @page {
            margin: 8mm 12mm;
            size: A4 portrait;
          }
          
          /* Esconde a barra lateral, banners, botões e elementos interativos */
          .ad-sidebar-container,
          .ad-banner-global,
          .ad-right-section, /* Esconde os botões Chamar Aluno, Trocar e Sair */
          .no-print,
          button,
          select,
          ::-webkit-scrollbar {
            display: none !important;
          }

          /* Remove limitações de altura e rolagem do layout do app */
          body, html, #root,
          .agenda-digital-wrapper,
          .ad-main-scroll,
          .ad-content-inner {
            height: auto !important;
            width: 100% !important;
            overflow: visible !important;
            position: static !important;
            margin: 0 !important;
            padding: 0 !important;
            display: block !important;
            background: white !important;
          }
          
          /* Remove totalmente os espaços extras entre o card do aluno e o boletim */
          .ad-main-grid {
            margin-top: -12px !important;
          }
          .ad-premium-card-wrapper {
            margin-bottom: 0 !important;
            padding-bottom: 0 !important;
          }

          /* Força a impressão das cores de fundo (como os cards do boletim) */
          * {
            -webkit-print-color-adjust: exact !important;
            print-color-adjust: exact !important;
            box-sizing: border-box !important;
          }

          /* Desativa animações do framer-motion que quebram a impressão */
          * {
            transform: none !important;
            animation: none !important;
            transition: none !important;
          }
          
          /* Ajustes de tipografia e espaçamento para papel */
          body {
            font-size: 11pt !important;
          }

          /* Compressão dos cards para caber de forma organizada e compacta */
          .print-main-wrapper {
            gap: 6px !important;
            margin-bottom: 6px !important;
          }
          
          .print-global-card {
            padding: 8px 14px !important;
            border-radius: 12px !important;
            break-inside: avoid !important;
            page-break-inside: avoid !important;
          }
          
          .print-media-value {
            font-size: 26px !important;
            line-height: 1 !important;
          }
          
          .print-disciplinas-wrapper {
            padding: 8px 12px !important;
            border-radius: 12px !important;
          }

          .print-disciplinas-wrapper h3 {
            font-size: 13px !important;
            margin: 0 !important;
          }
          
          .print-disciplinas-grid {
            grid-template-columns: repeat(2, 1fr) !important;
            gap: 5px 8px !important;
          }
          
          .print-disciplina-item {
            border-radius: 8px !important;
            break-inside: avoid !important;
            page-break-inside: avoid !important;
          }
        }
      `}} />

      <DisciplinaNotaCardStyles />

      <BoletimImageModal
        isOpen={boletimImageModalOpen}
        onClose={() => setBoletimImageModalOpen(false)}
        imageData={boletimImageData}
        isGenerating={isGeneratingBoletimImage}
      />
    </div>
  )
}
