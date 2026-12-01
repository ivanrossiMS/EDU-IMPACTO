import React, { useState, useRef, useEffect } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import { createPortal } from 'react-dom'
import { 
  X, SendIcon, Clock, FileText, Paperclip, Image as ImageIcon, 
  Bold, Italic, Underline, List, Link as LinkIcon, Smile, 
  ChevronRight, Save, UploadCloud, Users, Trash2, Calendar,
  Palette, BarChart2, CircleDollarSign, Shield, GraduationCap,
  Vote, Check, FileCheck2, AlignLeft, AlignCenter, AlignRight, AlignJustify, Type
} from 'lucide-react'
import Image from 'next/image'
import { UserAvatar } from '@/components/UserAvatar'
import { compressImage, compressVideo, compressPDF } from '@/lib/mediaCompressor'
import { uploadFileToSupabase } from '@/lib/upload/uploadClient'
import { useRelatorios } from '@/lib/relatoriosContext'
import { ReportsSelectionModal } from '@/components/agenda/ReportsSelectionModal'
import { EnqueteModal } from '@/components/agenda/enquetes/EnqueteModal'
import { EnqueteData } from '@/lib/enquetes/types'
import { AutorizacaoModal } from '@/components/agenda/autorizacoes/AutorizacaoModal'
import { AutorizacaoData } from '@/lib/autorizacoes/types'
import { formatComunicadoHtml, normalizeComunicadoHref } from '@/lib/utils/comunicadoLinks'

const AttachmentSize = ({ url, initialSize }: { url?: string; initialSize?: number | string | null }) => {
  const [sizeStr, setSizeStr] = useState<string>('');

  useEffect(() => {
    if (initialSize) {
      const bytes = typeof initialSize === 'number' ? initialSize : parseInt(initialSize, 10);
      if (!isNaN(bytes)) {
        if (bytes > 1048576) {
          setSizeStr((bytes / 1048576).toFixed(1) + ' MB');
        } else {
          setSizeStr((bytes / 1024).toFixed(0) + ' KB');
        }
        return;
      }
    }

    if (url && url.startsWith('http')) {
      fetch(url, { method: 'HEAD' })
        .then(res => {
          const cl = res.headers.get('content-length');
          if (cl) {
            const bytes = parseInt(cl, 10);
            if (bytes > 1048576) {
              setSizeStr((bytes / 1048576).toFixed(1) + ' MB');
            } else {
              setSizeStr((bytes / 1024).toFixed(0) + ' KB');
            }
          }
        })
        .catch(() => {});
    }
  }, [url, initialSize]);

  if (!sizeStr) return null;
  return <span>{sizeStr}</span>;
};

export interface CobrancaItem {
  id: string;
  titulo: string;
  valor: string;
  vencimento: string;
}

export interface NovoComunicadoModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSave: (data: any, isDraft: boolean) => void;
  initialData?: any; // Para edição
  currentUser: any;
  onClickSelectDest?: () => void;
  selectedDest?: any[];
  onRemoveDest?: (id: string) => void;
  onFillDirectly?: (payload: any) => void;
  allowedTurmasIds?: string[];
}

const EMOJIS = ['😀','😂','🥰','😎','🤔','🙌','👍','👏','🔥','🎉','📅','📢','📌','⭐','❤️']

export default function NovoComunicadoModal({
  isOpen, onClose, onSave, initialData, currentUser,
  onClickSelectDest, selectedDest = [], onRemoveDest, onFillDirectly,
  allowedTurmasIds
}: NovoComunicadoModalProps) {
  const [mounted, setMounted] = useState(false)
  useEffect(() => setMounted(true), [])

  const [titulo, setTitulo] = useState('')
  const [conteudo, setConteudo] = useState('')
  const [anexos, setAnexos] = useState<string[]>([])
  const [dataAgendamento, setDataAgendamento] = useState<string>('')
  
  const { templates: relatoriosTemplates = [] } = useRelatorios() || {}
  
  const [showRelsModal, setShowRelsModal] = useState(false)
  const [showEmojiPicker, setShowEmojiPicker] = useState(false)
  const [isUploading, setIsUploading] = useState(false)
  const [uploadProgress, setUploadProgress] = useState(0)
  const [uploadingText, setUploadingText] = useState('')
  const [showScheduleModal, setShowScheduleModal] = useState(false)
  const [tempAgendamento, setTempAgendamento] = useState('')
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [previewAttachment, setPreviewAttachment] = useState<{ url: string; type: string; name: string } | null>(null)

  // ASAAS Cobranças
  const [showCobrancaModal, setShowCobrancaModal] = useState(false)
  const [cobrancasList, setCobrancasList] = useState<CobrancaItem[]>([])
  const [editingCobrancaId, setEditingCobrancaId] = useState<string | null>(null)
  const [cobrancaInput, setCobrancaInput] = useState({ titulo: '', valor: '', vencimento: '' })

  // Enquete Interativa
  const [showEnqueteModal, setShowEnqueteModal] = useState(false)
  const [enqueteData, setEnqueteData] = useState<EnqueteData | null>(null)

  // Autorização Digital
  const [showAutorizacaoModal, setShowAutorizacaoModal] = useState(false)
  const [autorizacaoData, setAutorizacaoData] = useState<AutorizacaoData | null>(null)

  const editorRef = useRef<HTMLDivElement>(null)
  const [showFontSizePicker, setShowFontSizePicker] = useState(false)
  const [selectedFontSize, setSelectedFontSize] = useState('14px')
  const [currentAlign, setCurrentAlign] = useState<'left' | 'center' | 'right' | 'justify'>('left')

  const checkEditorState = () => {
    if (typeof document === 'undefined') return;
    try {
      if (document.queryCommandState('justifyCenter')) setCurrentAlign('center');
      else if (document.queryCommandState('justifyRight')) setCurrentAlign('right');
      else if (document.queryCommandState('justifyFull')) setCurrentAlign('justify');
      else setCurrentAlign('left');
    } catch(e) {}
  };

  const applyAlignment = (align: 'left' | 'center' | 'right' | 'justify') => {
    setCurrentAlign(align);
    const cmdMap = {
      left: 'justifyLeft',
      center: 'justifyCenter',
      right: 'justifyRight',
      justify: 'justifyFull'
    };
    document.execCommand(cmdMap[align], false);
    if (editorRef.current) {
      setConteudo(editorRef.current.innerHTML);
      editorRef.current.focus();
    }
  };

  const applyFontSize = (sizePx: string) => {
    setSelectedFontSize(sizePx);
    const sel = typeof window !== 'undefined' ? window.getSelection() : null;
    if (!sel || sel.rangeCount === 0 || sel.isCollapsed) {
      if (editorRef.current) {
        editorRef.current.style.fontSize = sizePx;
      }
      return;
    }

    document.execCommand('fontSize', false, '7');
    if (editorRef.current) {
      const fontTags = editorRef.current.getElementsByTagName('font');
      for (let i = 0; i < fontTags.length; i++) {
        if (fontTags[i].getAttribute('size') === '7') {
          fontTags[i].removeAttribute('size');
          fontTags[i].style.fontSize = sizePx;
          fontTags[i].style.lineHeight = '1.5';
        }
      }
      setConteudo(editorRef.current.innerHTML);
      editorRef.current.focus();
    }
  };

  const execCmd = (cmd: string, val: string | undefined = undefined) => {
    document.execCommand(cmd, false, val);
    if (editorRef.current) {
      setConteudo(editorRef.current.innerHTML);
      editorRef.current.focus();
    }
    checkEditorState();
  };
  
  useEffect(() => {
    if (isOpen) {
      if (initialData) {
        setTitulo(initialData.titulo || '')
        setConteudo(initialData.conteudo || initialData.texto || '')
        setAnexos(initialData.anexos || [])
        setEnqueteData(initialData.enquete || initialData.dados?.enquete || null)
        setAutorizacaoData(initialData.autorizacao || initialData.dados?.autorizacao || null)
        
        let loadedCobs: CobrancaItem[] = [];
        const rawCobs = initialData.cobrancas || initialData.dados?.cobrancas;
        if (Array.isArray(rawCobs) && rawCobs.length > 0) {
          loadedCobs = rawCobs.map((c: any, idx: number) => ({
            id: c.id || `cob_${Date.now()}_${idx}`,
            titulo: c.titulo || '',
            valor: String(c.valor || ''),
            vencimento: c.vencimento ? String(c.vencimento).split('T')[0] : ''
          }));
        } else {
          const initialCob = initialData.cobranca || initialData.dados?.cobranca;
          if (initialCob && (initialCob.valor || initialCob.titulo)) {
            loadedCobs = [{
              id: initialCob.id || `cob_${Date.now()}`,
              titulo: initialCob.titulo || '',
              valor: String(initialCob.valor || ''),
              vencimento: initialCob.vencimento ? String(initialCob.vencimento).split('T')[0] : ''
            }];
          }
        }
        setCobrancasList(loadedCobs);
        setEditingCobrancaId(null);
        setCobrancaInput({ titulo: '', valor: '', vencimento: '' });

        if (editorRef.current) {
          editorRef.current.innerHTML = initialData.conteudo || initialData.texto || ''
        }
      } else {
        setTitulo('')
        setConteudo('')
        setAnexos([])
        setDataAgendamento('')
        setCobrancasList([])
        setEditingCobrancaId(null)
        setCobrancaInput({ titulo: '', valor: '', vencimento: '' })
        setEnqueteData(null)
        setAutorizacaoData(null)
        if (editorRef.current) editorRef.current.innerHTML = ''
      }
    } else {
      // Clear completely on close
      setTitulo('')
      setConteudo('')
      setAnexos([])
      setDataAgendamento('')
      setCobrancasList([])
      setEditingCobrancaId(null)
      setCobrancaInput({ titulo: '', valor: '', vencimento: '' })
      setEnqueteData(null)
      setAutorizacaoData(null)
      if (editorRef.current) editorRef.current.innerHTML = ''
      localStorage.removeItem('@edu-impacto/comunicado-draft')
      setShowRelsModal(false)
      setShowCobrancaModal(false)
      setShowEnqueteModal(false)
      setShowAutorizacaoModal(false)
      setShowScheduleModal(false)
      setShowEmojiPicker(false)
    }
  }, [isOpen, initialData])

  // Rascunho Automático Local
  useEffect(() => {
    if (isOpen && !initialData) {
      const savedDraft = localStorage.getItem('@edu-impacto/comunicado-draft');
      if (savedDraft) {
        try {
          const parsed = JSON.parse(savedDraft);
          if (parsed.titulo) setTitulo(parsed.titulo);
          if (parsed.conteudo) {
            setConteudo(parsed.conteudo);
            if (editorRef.current) editorRef.current.innerHTML = parsed.conteudo;
          }
        } catch (e) {}
      }
    }
  }, [isOpen, initialData]);

  useEffect(() => {
    if (isOpen && !initialData && (titulo || conteudo)) {
      const timeoutId = setTimeout(() => {
        localStorage.setItem('@edu-impacto/comunicado-draft', JSON.stringify({ titulo, conteudo }));
      }, 1000);
      return () => clearTimeout(timeoutId);
    }
  }, [titulo, conteudo, isOpen, initialData]);

  const handleAction = async (isDraft: boolean) => {
    if (isSubmitting) return;
    setIsSubmitting(true);
    try {
      let finalAnexos = [...anexos];
      if (enqueteData) {
        finalAnexos = finalAnexos.filter(a => !String(a).startsWith('Enquete:'));
        finalAnexos.push(`Enquete: ${enqueteData.pergunta}|enquete:${enqueteData.id}|enquete`);
      } else {
        finalAnexos = finalAnexos.filter(a => !String(a).startsWith('Enquete:'));
      }

      if (autorizacaoData) {
        finalAnexos = finalAnexos.filter(a => !String(a).startsWith('Autorização:'));
        finalAnexos.push(`Autorização: ${autorizacaoData.titulo}|autorizacao:${autorizacaoData.id}|autorizacao`);
      } else {
        finalAnexos = finalAnexos.filter(a => !String(a).startsWith('Autorização:'));
      }

      finalAnexos = finalAnexos.filter(a => !String(a).startsWith('Cobrança:') && !String(a).startsWith('Cobranca:'));
      if (cobrancasList.length > 0) {
        cobrancasList.forEach(cob => {
          if (cob.valor) {
            finalAnexos.push(`Cobrança: ${cob.titulo || 'Cobrança'}|cobranca:${cob.valor}|cobranca`);
          }
        });
      }

      const normalizedConteudo = conteudo ? formatComunicadoHtml(conteudo).html : conteudo;

      await onSave({
        titulo,
        conteudo: normalizedConteudo,
        anexos: finalAnexos,
        dataAgendamento,
        cobrancas: cobrancasList,
        cobranca: cobrancasList[0] || null,
        enquete: enqueteData || null,
        autorizacao: autorizacaoData || null
      }, isDraft);
      localStorage.removeItem('@edu-impacto/comunicado-draft');
    } finally {
      // The parent component might close the modal, so we reset state
      setTimeout(() => setIsSubmitting(false), 500);
    }
  }

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;
    
    // Converte para um array estático antes de limpar o valor do input (FileList é vivo e zera ao limpar o value)
    const filesArray = Array.from(files);
    e.target.value = '';
    
    const MAX_SIZE = 100 * 1024 * 1024;

    // Valida o limite de tamanho para cada arquivo
    for (const file of filesArray) {
      if (file.size > MAX_SIZE) {
        alert(`O arquivo "${file.name}" excede o limite de tamanho permitido de 100MB.`);
        return;
      }
    }

    setIsUploading(true);
    setUploadProgress(0);

    try {
      for (let i = 0; i < filesArray.length; i++) {
        const file = filesArray[i];
        const displayIndex = i + 1;
        const totalFiles = filesArray.length;
        
        setUploadingText(`Processando "${file.name}" (${displayIndex}/${totalFiles})...`);
        setUploadProgress(Math.round((i / totalFiles) * 100));

        let fileToUpload: File = file;

        // Compressão automática baseada no tipo de mídia
        if (file.type.startsWith('image/')) {
          setUploadProgress(Math.round(((i + 0.1) / totalFiles) * 100));
          fileToUpload = await compressImage(file, { format: 'image/webp' });
          setUploadProgress(Math.round(((i + 0.4) / totalFiles) * 100));
        } else if (file.type.startsWith('video/')) {
          setUploadProgress(Math.round(((i + 0.1) / totalFiles) * 100));
          fileToUpload = await compressVideo(file, (percent) => {
            const fileFraction = 0.1 + (percent * 0.4 / 100);
            setUploadProgress(Math.round(((i + fileFraction) / totalFiles) * 100));
          }) as File;
        } else if (file.type === 'application/pdf') {
          setUploadProgress(Math.round(((i + 0.1) / totalFiles) * 100));
          fileToUpload = await compressPDF(file, (percent) => {
            const fileFraction = 0.1 + (percent * 0.4 / 100);
            setUploadProgress(Math.round(((i + fileFraction) / totalFiles) * 100));
          });
        }

        setUploadingText(`Enviando "${fileToUpload.name}" (${displayIndex}/${totalFiles})...`);
        setUploadProgress(Math.round(((i + 0.6) / totalFiles) * 100));

        const uploadRes = await uploadFileToSupabase({
          bucket: 'comunicados-midia',
          file: fileToUpload,
          usageType: 'common' 
        });

        if (!uploadRes.ok || !uploadRes.url) {
          alert(uploadRes.error || `Erro no envio do arquivo: ${file.name}`);
          continue; // Prossegue com os outros arquivos se houver falha em um
        }

        setUploadProgress(Math.round(((i + 1.0) / totalFiles) * 100));
        // Adiciona à lista de anexos no formato: nome|url|tipo|tamanho_comprimido|tamanho_original
        setAnexos(prev => [...prev, `${fileToUpload.name}|${uploadRes.url}|${fileToUpload.type}|${fileToUpload.size}|${file.size}`]);
      }

      setUploadingText('Todos os arquivos foram enviados!');
      setUploadProgress(100);
      setTimeout(() => { 
        setIsUploading(false); 
        setUploadProgress(0); 
        setUploadingText('');
      }, 1000);
    } catch (err: any) {
      alert('Erro inesperado no envio de arquivos: ' + (err?.message || ''));
      setIsUploading(false);
      setUploadProgress(0);
      setUploadingText('');
    }
  }

  if (!isOpen) return null;

  if (!isOpen) return null;

  const modalContent = (
    <div style={{
      position: 'fixed',
      inset: 0,
      background: 'rgba(15, 23, 42, 0.4)',
      backdropFilter: 'none',
      zIndex: 999999,
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'center'
    }}>
      <style>{`
        .ad-nc-container {
          width: 100%;
          height: 100dvh;
          background: #F8FAFC;
          display: flex;
          flex-direction: column;
          position: absolute;
          top: 0;
          left: 0;
          z-index: 999999;
          overflow: hidden;
        }
        @media (min-width: 1024px) {
          .ad-nc-container {
            max-width: 900px;
            height: 92vh;
            position: relative;
            top: auto;
            left: auto;
            border-radius: 28px;
            box-shadow: 0 25px 50px -12px rgba(0, 0, 0, 0.25);
          }
        }
        
        .ad-nc-header {
          padding: max(54px, calc(env(safe-area-inset-top, 0px) + 16px)) 20px 16px 20px;
          display: flex;
          align-items: center;
          justify-content: space-between;
          background: linear-gradient(135deg, #4f46e5 0%, #7c3aed 100%);
          border-bottom: 1px solid rgba(255,255,255,0.2);
          flex-shrink: 0;
          z-index: 10;
          color: white;
        }
        @media (min-width: 1024px) {
          .ad-nc-header {
            padding: 16px 20px;
          }
        }
        
        .ad-nc-btn-send {
          background: linear-gradient(135deg, #6D5DF6 0%, #8B5CF6 100%);
          color: white;
          height: 40px;
          width: 40px;
          border-radius: 14px;
          display: flex;
          align-items: center;
          justify-content: center;
          border: none;
          cursor: pointer;
          box-shadow: 0 4px 12px rgba(109, 93, 246, 0.3);
          transition: all 0.2s ease;
        }
        .ad-nc-btn-send:hover {
          transform: scale(1.05);
          box-shadow: 0 6px 16px rgba(109, 93, 246, 0.4);
        }
        .ad-nc-btn-send:active {
          transform: scale(0.95);
        }
        
        .ad-nc-body {
          flex: 1;
          overflow-y: auto;
          padding: 14px 16px 80px 16px;
          display: flex;
          flex-direction: column;
          gap: 12px;
        }
        @media (min-width: 1024px) {
          .ad-nc-body {
            padding: 18px 24px 86px 24px;
            gap: 14px;
          }
        }
        
        .ad-nc-section-title {
          display: flex;
          align-items: center;
          gap: 8px;
          font-size: 13.5px;
          font-weight: 700;
          color: #0F172A;
          margin-bottom: 6px;
          letter-spacing: -0.01em;
        }
        .ad-nc-section-number {
          width: 20px;
          height: 20px;
          border-radius: 10px;
          background: #6D5DF6;
          color: white;
          font-size: 11px;
          font-weight: 800;
          display: flex;
          align-items: center;
          justify-content: center;
          flex-shrink: 0;
        }
        
        .ad-nc-card {
          background: #FFFFFF;
          border-radius: 14px;
          border: 1px solid #E2E8F0;
          padding: 10px 14px;
          box-shadow: 0 1px 3px rgba(0,0,0,0.02);
        }
        
        .ad-nc-btn-dest {
          width: 100%;
          display: flex;
          align-items: center;
          justify-content: space-between;
          background: transparent;
          border: none;
          padding: 2px 0;
          cursor: pointer;
          font-size: 14px;
          font-weight: 600;
          color: #0F172A;
          transition: opacity 0.2s;
        }
        .ad-nc-btn-dest:hover { opacity: 0.75; }
        
        .ad-nc-chip {
          display: inline-flex;
          align-items: center;
          gap: 5px;
          background: #F1F5F9;
          color: #475569;
          padding: 4px 10px;
          border-radius: 9999px;
          font-size: 12px;
          font-weight: 600;
          margin: 2px 4px 2px 0;
        }
        
        .ad-nc-input {
          width: 100%;
          border: none;
          outline: none;
          font-size: 14px;
          color: #0F172A;
          background: transparent;
          font-weight: 500;
        }
        .ad-nc-input::placeholder { color: #94A3B8; }
        
        .ad-nc-editor {
          min-height: 165px;
          outline: none;
          font-size: 14px;
          line-height: 1.6;
          color: #0F172A;
          padding-bottom: 8px;
        }
        .ad-nc-editor a,
        .ad-nc-editor a:visited {
          color: #2563eb !important;
          font-weight: 700 !important;
          text-decoration: underline !important;
          text-underline-offset: 2px;
          cursor: pointer;
        }
        .ad-nc-editor a * {
          color: inherit !important;
          font-weight: inherit !important;
          text-decoration: inherit !important;
        }
        @media (min-width: 1024px) {
          .ad-nc-editor {
            min-height: 210px;
          }
        }
        .ad-nc-editor [align="left"], .ad-nc-editor [style*="text-align: left"] { text-align: left; }
        .ad-nc-editor [align="center"], .ad-nc-editor [style*="text-align: center"] { text-align: center; }
        .ad-nc-editor [align="right"], .ad-nc-editor [style*="text-align: right"] { text-align: right; }
        .ad-nc-editor [align="justify"], .ad-nc-editor [style*="text-align: justify"] { text-align: justify; text-justify: inter-word; }
        .ad-nc-editor:empty:before {
          content: attr(data-placeholder);
          color: #94A3B8;
          pointer-events: none;
          display: block; /* For Firefox */
        }
        
        .ad-nc-toolbar {
          display: flex;
          gap: 3px;
          flex-wrap: wrap;
          align-items: center;
          padding-top: 8px;
          border-top: 1px solid #F1F5F9;
        }
        .ad-nc-tool-btn {
          min-width: 29px;
          height: 29px;
          padding: 0 4px;
          border-radius: 8px;
          display: flex;
          align-items: center;
          justify-content: center;
          background: transparent;
          border: none;
          color: #64748B;
          cursor: pointer;
          transition: all 0.2s;
        }
        .ad-nc-tool-btn:hover {
          background: #F1F5F9;
          color: #0F172A;
        }
        .ad-nc-tool-btn.active {
          background: #EEF2FF;
          color: #4F46E5;
        }
        
        .ad-nc-dropzone {
          border: 2px dashed #E2E8F0;
          border-radius: 12px;
          padding: 10px 14px;
          display: flex;
          flex-direction: row;
          align-items: center;
          justify-content: flex-start;
          gap: 10px;
          cursor: pointer;
          background: #FAFAFA;
          transition: all 0.2s;
        }
        .ad-nc-dropzone:hover {
          border-color: #8B5CF6;
          background: #F5F3FF;
        }
        .ad-nc-attach-grid {
          display: grid !important;
          grid-template-columns: repeat(5, minmax(0, 1fr)) !important;
          gap: 6px !important;
          width: 100% !important;
        }
        @media (max-width: 640px) {
          .ad-nc-attach-grid {
            grid-template-columns: repeat(3, minmax(0, 1fr)) !important;
          }
        }
        @media (max-width: 340px) {
          .ad-nc-attach-grid {
            grid-template-columns: repeat(2, minmax(0, 1fr)) !important;
          }
        }
        .ad-nc-attach-btn {
          width: 100% !important;
          height: 35px !important;
          min-height: 35px !important;
          padding: 0 6px !important;
          display: flex !important;
          flex-direction: row !important;
          align-items: center !important;
          justify-content: center !important;
          gap: 5px !important;
          border-radius: 10px !important;
          border: 1.5px solid rgba(99, 102, 241, 0.16) !important;
          background: linear-gradient(135deg, rgba(255, 255, 255, 0.96) 0%, rgba(246, 248, 255, 0.88) 100%) !important;
          box-shadow: 0 2px 8px -2px rgba(67, 24, 255, 0.05), inset 0 1px 0 rgba(255, 255, 255, 0.95) !important;
          backdrop-filter: blur(12px) !important;
          cursor: pointer !important;
          transition: all 0.22s cubic-bezier(0.4, 0, 0.2, 1) !important;
          box-sizing: border-box !important;
          text-decoration: none !important;
        }
        .ad-nc-attach-btn:hover {
          background: #ffffff !important;
          border-color: #6366f1 !important;
          transform: translateY(-1px) !important;
          box-shadow: 0 4px 12px -2px rgba(99, 102, 241, 0.14), inset 0 1px 0 #ffffff !important;
        }
        .ad-nc-attach-btn:active {
          transform: scale(0.97) !important;
        }
        .ad-nc-attach-icon-wrap {
          width: 22px !important;
          height: 22px !important;
          border-radius: 6px !important;
          display: flex !important;
          align-items: center !important;
          justify-content: center !important;
          flex-shrink: 0 !important;
          transition: all 0.2s !important;
        }
        .ad-nc-attach-label {
          font-size: 11.5px !important;
          font-weight: 600 !important;
          color: #334155 !important;
          letter-spacing: -0.01em !important;
          white-space: nowrap !important;
          overflow: hidden !important;
          text-overflow: ellipsis !important;
        }
        @media (max-width: 380px) {
          .ad-nc-attach-grid {
            gap: 5px !important;
          }
          .ad-nc-attach-label {
            font-size: 11px !important;
          }
          .ad-nc-attach-icon-wrap {
            width: 19px !important;
            height: 19px !important;
          }
        }
        
        .ad-nc-footer {
          position: absolute;
          bottom: 0;
          left: 0;
          right: 0;
          height: 66px;
          background: rgba(255, 255, 255, 0.88);
          backdrop-filter: blur(12px);
          -webkit-backdrop-filter: blur(12px);
          border-top: 1px solid rgba(226, 232, 240, 0.7);
          display: grid;
          grid-template-columns: 1fr 1fr 1.3fr;
          gap: 10px;
          padding: 8px 14px;
          z-index: 10;
        }
        
        .ad-nc-footer-btn {
          border-radius: 12px;
          display: flex;
          align-items: center;
          justify-content: center;
          gap: 6px;
          font-size: 13.5px;
          font-weight: 700;
          border: none;
          cursor: pointer;
          transition: all 0.2s;
        }
        .ad-nc-btn-secondary {
          background: #FFFFFF;
          color: #0F172A;
          border: 1px solid #E2E8F0;
          box-shadow: 0 1px 2px rgba(0,0,0,0.05);
        }
        .ad-nc-btn-secondary:hover {
          background: #F8FAFC;
        }
        .ad-nc-btn-secondary:active {
          transform: scale(0.98);
        }
        
        /* Custom scrollbar for webkit */
        .ad-nc-body::-webkit-scrollbar {
          width: 6px;
        }
        .ad-nc-body::-webkit-scrollbar-track {
          background: transparent;
        }
        .ad-nc-body::-webkit-scrollbar-thumb {
          background: #CBD5E1;
          border-radius: 10px;
        }
      `}</style>
      
      <motion.div 
        initial={{ y: '100%', opacity: 0.5 }}
        animate={{ y: 0, opacity: 1 }}
        exit={{ y: '100%', opacity: 0.5 }}
        transition={{ type: 'spring', damping: 26, stiffness: 260 }}
        className="ad-nc-container"
      >
        {/* HEADER */}
        <div className="ad-nc-header">
          
          <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-start', gap: 8, flex: 1, minWidth: 0 }}>
            <h2 style={{ fontSize: 20, fontWeight: 800, color: '#fff', margin: 0, letterSpacing: -0.4 }}>{initialData ? 'Editar Comunicado' : 'Novo Comunicado'}</h2>
            
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, width: '100%' }}>
              <div style={{ border: '1.5px solid rgba(255,255,255,0.35)', borderRadius: '50%', padding: 1.5 }}>
                <UserAvatar
                  userId={initialData?.id ? (initialData?.autorId || initialData?.dados?.autorId || currentUser?.id) : currentUser?.id}
                  name={initialData?.id ? (initialData?.autor || initialData?.dados?.autor || currentUser?.nome || 'Usuário') : (currentUser?.nome || 'Usuário')}
                  fotoUrl={initialData?.id ? (initialData?.autorFoto || initialData?.dados?.autorFoto) : currentUser?.foto}
                  size={28}
                />
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-start', flex: 1, minWidth: 0 }}>
                <span style={{ fontSize: 14, fontWeight: 700, color: '#fff', lineHeight: 1.1, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', width: '100%' }}>
                  {initialData?.id ? (initialData?.autor || initialData?.dados?.autor || currentUser?.nome || 'Usuário ERP') : (currentUser?.nome || 'Usuário ERP')}
                </span>
                <span style={{ fontSize: 11.5, color: 'rgba(255,255,255,0.85)', fontWeight: 600, marginTop: 2 }}>
                  {initialData?.id ? (initialData?.autorCargo || initialData?.dados?.autorCargo || currentUser?.cargo || currentUser?.perfil || 'Administração') : (currentUser?.cargo || currentUser?.perfil || 'Administração')}
                </span>
              </div>
            </div>
          </div>
          
          <button 
            onClick={onClose}
            aria-label="Fechar"
            style={{ 
              width: 36, height: 36, borderRadius: 18, border: 'none', 
              background: 'rgba(255,255,255,0.2)', color: '#fff', display: 'flex', 
              alignItems: 'center', justifyContent: 'center', cursor: 'pointer',
              transition: 'all 0.2s', backdropFilter: 'none',
              alignSelf: 'center',
              flexShrink: 0
            }}
            onMouseEnter={e => e.currentTarget.style.background = 'rgba(255,255,255,0.3)'}
            onMouseLeave={e => e.currentTarget.style.background = 'rgba(255,255,255,0.2)'}
          >
            <X size={18} />
          </button>
        </div>

        {/* BODY */}
        <div className="ad-nc-body">
          
          {/* SECTION 1: DESTINATARIOS */}
          <div>
            <div className="ad-nc-section-title">
              <div className="ad-nc-section-number">1</div>
              Destinatários
            </div>
            
            <div className="ad-nc-card" style={{ padding: '8px 12px', cursor: 'pointer' }} onClick={onClickSelectDest}>
              <div className="ad-nc-btn-dest">
                <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                  <Users size={18} color="#6D5DF6" />
                  <span style={{ fontSize: 14, fontWeight: 600 }}>Selecionar destinatários</span>
                </div>
                <ChevronRight size={18} color="#94A3B8" />
              </div>
              
              {selectedDest.length > 0 && (
                <div style={{ marginTop: 8, display: 'flex', flexWrap: 'wrap', gap: 6, maxHeight: 120, overflowY: 'auto' }}>
                  {selectedDest
                    .filter((d, index, self) => {
                      const key = d.id ? `${d.type || ''}:${d.id}` : `idx_${index}`
                      return self.findIndex(x => (x.id ? `${x.type || ''}:${x.id}` : '') === key) === index
                    })
                    .map((d, i) => {
                    const isEquipe = d.type === 'grupo' || d.type === 'funcionario'
                    return (
                      <div 
                        key={d.id ? `${d.type || 'dest'}_${d.id}` : `dest_${i}`} 
                        className="ad-nc-chip" 
                        style={{
                          background: isEquipe ? '#F5F3FF' : '#EEF2FF',
                          color: isEquipe ? '#6D28D9' : '#3730A3',
                          border: isEquipe ? '1px solid #DDD6FE' : '1px solid #C7D2FE',
                          margin: 0
                        }}
                        onClick={e => e.stopPropagation()}
                      >
                        {d.type === 'turma' ? (
                          <GraduationCap size={12} />
                        ) : d.type === 'grupo' ? (
                          <Shield size={12} />
                        ) : (
                          <UserAvatar name={d.name} size={15} />
                        )}
                        <span>{d.name}</span>
                        {onRemoveDest && (
                          <button 
                            onClick={() => onRemoveDest(d.id)} 
                            style={{ background: 'transparent', border: 0, cursor: 'pointer', display: 'flex', color: isEquipe ? '#8B5CF6' : '#818CF8', padding: 2 }}
                          >
                            <X size={11} />
                          </button>
                        )}
                      </div>
                    )
                  })}
                </div>
              )}
            </div>

          </div>

          {/* SECTION 2: TITULO */}
          <div>
            <div className="ad-nc-section-title">
              <div className="ad-nc-section-number">2</div>
              Título do comunicado
            </div>
            
            <div className="ad-nc-card" style={{ display: 'flex', alignItems: 'center', padding: '9px 12px' }}>
              <input 
                className="ad-nc-input" 
                placeholder="Digite o título" 
                value={titulo}
                onChange={e => setTitulo(e.target.value.substring(0, 120))}
              />
              <div style={{ fontSize: 11.5, fontWeight: 600, color: '#94A3B8', flexShrink: 0 }}>
                {titulo.length}/120
              </div>
            </div>
          </div>

          {/* SECTION 3: MENSAGEM */}
          <div>
            <div className="ad-nc-section-title">
              <div className="ad-nc-section-number">3</div>
              Mensagem <span style={{ fontWeight: 500, color: '#94A3B8', fontSize: 12 }}>(opcional)</span>
            </div>
            
            <div className="ad-nc-card" style={{ padding: '12px 14px' }}>
              <div 
                ref={editorRef}
                contentEditable
                className="ad-nc-editor"
                data-placeholder="Escreva sua mensagem..."
                onInput={e => setConteudo(e.currentTarget.innerHTML)}
                onKeyUp={checkEditorState}
                onMouseUp={checkEditorState}
              />
              
              <div style={{ display: 'flex', justifyContent: 'flex-end', margin: '2px 0 5px 0' }}>
                 <div style={{ fontSize: 11, fontWeight: 600, color: '#94A3B8' }}>
                   {conteudo.replace(/<[^>]*>/g, '').length}/2000
                 </div>
              </div>
              
              <div className="ad-nc-toolbar">
                <button type="button" className="ad-nc-tool-btn" onMouseDown={e => { e.preventDefault(); execCmd('bold'); }} title="Negrito"><Bold size={15}/></button>
                <button type="button" className="ad-nc-tool-btn" onMouseDown={e => { e.preventDefault(); execCmd('italic'); }} title="Itálico"><Italic size={15}/></button>
                <button type="button" className="ad-nc-tool-btn" onMouseDown={e => { e.preventDefault(); execCmd('underline'); }} title="Sublinhado"><Underline size={15}/></button>

                <div style={{ width: 1, height: 16, background: '#E2E8F0', margin: 'auto 2px' }} />

                {/* Tamanho da Fonte */}
                <div style={{ position: 'relative' }}>
                  <button
                    type="button"
                    className={`ad-nc-tool-btn ${showFontSizePicker ? 'active' : ''}`}
                    onMouseDown={e => {
                      e.preventDefault();
                      setShowFontSizePicker(!showFontSizePicker);
                      setShowEmojiPicker(false);
                    }}
                    title="Tamanho da Fonte"
                    style={{
                      width: 'auto',
                      padding: '0 6px',
                      gap: 3,
                      display: 'inline-flex',
                      alignItems: 'center',
                      fontSize: 11,
                      fontWeight: 700,
                      background: showFontSizePicker ? '#EEF2FF' : 'transparent',
                      color: showFontSizePicker ? '#4F46E5' : '#64748B'
                    }}
                  >
                    <Type size={14} />
                    <span style={{ fontSize: 11 }}>{selectedFontSize}</span>
                  </button>

                  {showFontSizePicker && (
                    <div style={{
                      position: 'absolute',
                      bottom: 40,
                      left: 0,
                      background: '#ffffff',
                      border: '1px solid #E2E8F0',
                      borderRadius: 12,
                      padding: 5,
                      boxShadow: '0 16px 36px -8px rgba(15, 23, 42, 0.18)',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: 2,
                      zIndex: 110,
                      minWidth: 150
                    }}>
                      {[
                        { label: 'Pequeno', size: '12px' },
                        { label: 'Normal (Padrão)', size: '14px' },
                        { label: 'Médio', size: '16px' },
                        { label: 'Grande', size: '18px' },
                        { label: 'Título', size: '20px' },
                        { label: 'Destaque', size: '24px' }
                      ].map(item => (
                        <button
                          key={item.size}
                          type="button"
                          onMouseDown={e => {
                            e.preventDefault();
                            applyFontSize(item.size);
                            setShowFontSizePicker(false);
                          }}
                          style={{
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'space-between',
                            padding: '6px 10px',
                            borderRadius: 6,
                            border: 'none',
                            background: selectedFontSize === item.size ? '#EEF2FF' : 'transparent',
                            color: selectedFontSize === item.size ? '#4F46E5' : '#1E293B',
                            cursor: 'pointer',
                            fontWeight: selectedFontSize === item.size ? 700 : 500,
                            textAlign: 'left'
                          }}
                          onMouseEnter={e => {
                            if (selectedFontSize !== item.size) e.currentTarget.style.background = '#F1F5F9';
                          }}
                          onMouseLeave={e => {
                            if (selectedFontSize !== item.size) e.currentTarget.style.background = 'transparent';
                          }}
                        >
                          <span style={{ fontSize: item.size }}>{item.label}</span>
                          <span style={{ fontSize: 11, color: '#94A3B8' }}>{item.size}</span>
                        </button>
                      ))}
                    </div>
                  )}
                </div>

                <div style={{ width: 1, height: 16, background: '#E2E8F0', margin: 'auto 2px' }} />

                {/* Alinhamento: Esquerda, Centralizado, Direita, Justificado */}
                <button
                  type="button"
                  className={`ad-nc-tool-btn ${currentAlign === 'left' ? 'active' : ''}`}
                  onMouseDown={e => {
                    e.preventDefault();
                    applyAlignment('left');
                  }}
                  title="Alinhar à Esquerda"
                >
                  <AlignLeft size={15} />
                </button>
                <button
                  type="button"
                  className={`ad-nc-tool-btn ${currentAlign === 'center' ? 'active' : ''}`}
                  onMouseDown={e => {
                    e.preventDefault();
                    applyAlignment('center');
                  }}
                  title="Centralizar"
                >
                  <AlignCenter size={15} />
                </button>
                <button
                  type="button"
                  className={`ad-nc-tool-btn ${currentAlign === 'right' ? 'active' : ''}`}
                  onMouseDown={e => {
                    e.preventDefault();
                    applyAlignment('right');
                  }}
                  title="Alinhar à Direita"
                >
                  <AlignRight size={15} />
                </button>
                <button
                  type="button"
                  className={`ad-nc-tool-btn ${currentAlign === 'justify' ? 'active' : ''}`}
                  onMouseDown={e => {
                    e.preventDefault();
                    applyAlignment('justify');
                  }}
                  title="Justificado"
                >
                  <AlignJustify size={15} />
                </button>

                <div style={{ width: 1, height: 16, background: '#E2E8F0', margin: 'auto 2px' }} />

                <button type="button" className="ad-nc-tool-btn" onMouseDown={e => { e.preventDefault(); execCmd('insertUnorderedList'); }} title="Lista"><List size={15}/></button>
                <button type="button" className="ad-nc-tool-btn" onMouseDown={e => {
                   e.preventDefault();
                   const rawUrl = prompt('Digite o link:');
                   const safeUrl = rawUrl ? normalizeComunicadoHref(rawUrl) : null;
                   if (!safeUrl) return;
                   const sel = window.getSelection();
                   if (sel && sel.rangeCount > 0 && !sel.isCollapsed) {
                     execCmd('createLink', safeUrl);
                   } else {
                     const escapedUrl = safeUrl
                       .replace(/&/g, '&amp;')
                       .replace(/"/g, '&quot;')
                       .replace(/</g, '&lt;')
                       .replace(/>/g, '&gt;');
                     execCmd('insertHTML', `<a href="${escapedUrl}" target="_blank" rel="noopener noreferrer" style="color: #2563eb; font-weight: 700; text-decoration: underline;">${escapedUrl}</a>`);
                   }
                   if (editorRef.current) {
                     editorRef.current.querySelectorAll('a').forEach((anchor) => {
                       const normalized = normalizeComunicadoHref(anchor.getAttribute('href') || '');
                       if (normalized) {
                         anchor.setAttribute('href', normalized);
                         anchor.setAttribute('target', '_blank');
                         anchor.setAttribute('rel', 'noopener noreferrer');
                         anchor.style.color = '#2563eb';
                         anchor.style.fontWeight = '700';
                         anchor.style.textDecoration = 'underline';
                       }
                     });
                     setConteudo(editorRef.current.innerHTML);
                   }
                }} title="Inserir Link"><LinkIcon size={15}/></button>

                <label className="ad-nc-tool-btn" style={{ position: 'relative', overflow: 'hidden' }} title="Cor do Texto">
                  <Palette size={15}/>
                  <input type="color" onChange={(e) => { execCmd('foreColor', e.target.value); }} style={{ position: 'absolute', opacity: 0, width: '100%', height: '100%', cursor: 'pointer' }} />
                </label>

                <div style={{ position: 'relative' }}>
                  <button type="button" className="ad-nc-tool-btn" onMouseDown={e => { e.preventDefault(); setShowEmojiPicker(!showEmojiPicker); setShowFontSizePicker(false); }} title="Emojis"><Smile size={15}/></button>
                  {showEmojiPicker && (
                    <div style={{ position: 'absolute', bottom: 40, left: -50, background: '#fff', border: '1px solid #e2e8f0', borderRadius: 14, padding: 10, boxShadow: '0 20px 40px -10px rgba(0,0,0,0.15)', display: 'grid', gridTemplateColumns: 'repeat(5, 1fr)', gap: 6, zIndex: 110 }}>
                      {EMOJIS.map(emoji => (
                        <button key={emoji} type="button" onMouseDown={e => { e.preventDefault(); execCmd('insertText', emoji); setShowEmojiPicker(false); }} style={{ background: 'transparent', border: 0, fontSize: 20, cursor: 'pointer', padding: 5, borderRadius: 6, transition: 'transform 0.2s' }} onMouseEnter={e => e.currentTarget.style.transform = 'scale(1.2)'} onMouseLeave={e => e.currentTarget.style.transform = 'scale(1)'}>
                          {emoji}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            </div>
          </div>

          {/* ANEXOS */}
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 6, color: '#64748B', fontWeight: 700, fontSize: 13 }}>
              <Paperclip size={15} color="#8B5CF6" />
              Anexos <span style={{ fontWeight: 500, color: '#94A3B8', fontSize: 12 }}>(opcional)</span>
            </div>
            
            <div className="ad-nc-attach-grid">
              <label 
                className="ad-nc-attach-btn" 
                title="Anexar arquivos ou imagens"
              >
                <div className="ad-nc-attach-icon-wrap" style={{ background: 'rgba(99, 102, 241, 0.08)' }}>
                  <Paperclip size={14} color="#6366F1" style={{ filter: 'drop-shadow(0 1px 2px rgba(99, 102, 241, 0.2))' }} />
                </div>
                <span className="ad-nc-attach-label">Anexar</span>
                <input type="file" accept="image/*,video/*,.pdf,.doc,.docx,.xls,.xlsx" multiple hidden onChange={handleFileUpload} />
              </label>

              <button 
                type="button"
                className="ad-nc-attach-btn"
                onClick={(e) => { e.preventDefault(); setShowRelsModal(true); }}
                title="Anexar relatório"
              >
                <div className="ad-nc-attach-icon-wrap" style={{ background: 'rgba(14, 165, 233, 0.08)' }}>
                  <BarChart2 size={14} color="#0284C7" style={{ filter: 'drop-shadow(0 1px 2px rgba(2, 132, 199, 0.2))' }} />
                </div>
                <span className="ad-nc-attach-label">Relatório</span>
              </button>

              <button 
                type="button"
                className="ad-nc-attach-btn"
                onClick={(e) => { e.preventDefault(); setShowEnqueteModal(true); }}
                title="Criar e personalizar enquete interativa"
                style={enqueteData ? { borderColor: '#F59E0B', background: 'rgba(245, 158, 11, 0.06)', position: 'relative' } : { position: 'relative' }}
              >
                <div className="ad-nc-attach-icon-wrap" style={{ background: 'rgba(245, 158, 11, 0.1)' }}>
                  <Vote size={14} color="#D97706" style={{ filter: 'drop-shadow(0 1px 2px rgba(217, 119, 6, 0.25))' }} />
                </div>
                <span className="ad-nc-attach-label">Enquete</span>
                {enqueteData && (
                  <span style={{
                    position: 'absolute',
                    top: 4,
                    right: 5,
                    width: 6,
                    height: 6,
                    borderRadius: '50%',
                    background: '#10B981',
                    boxShadow: '0 0 6px #10B981'
                  }} />
                )}
              </button>

              <button 
                type="button"
                className="ad-nc-attach-btn"
                onClick={(e) => { e.preventDefault(); setShowAutorizacaoModal(true); }}
                title="Criar e personalizar termo de autorização ou passeio"
                style={autorizacaoData ? { borderColor: '#10B981', background: 'rgba(16, 185, 129, 0.06)', position: 'relative' } : { position: 'relative' }}
              >
                <div className="ad-nc-attach-icon-wrap" style={{ background: 'rgba(16, 185, 129, 0.1)' }}>
                  <FileCheck2 size={14} color="#059669" style={{ filter: 'drop-shadow(0 1px 2px rgba(5, 150, 105, 0.25))' }} />
                </div>
                <span className="ad-nc-attach-label">Autorização</span>
                {autorizacaoData && (
                  <span style={{
                    position: 'absolute',
                    top: 4,
                    right: 5,
                    width: 6,
                    height: 6,
                    borderRadius: '50%',
                    background: '#10B981',
                    boxShadow: '0 0 6px #10B981'
                  }} />
                )}
              </button>

              <button 
                type="button"
                className="ad-nc-attach-btn"
                onClick={(e) => { 
                  e.preventDefault(); 
                  setEditingCobrancaId(null);
                  setCobrancaInput({ titulo: '', valor: '', vencimento: '' });
                  setShowCobrancaModal(true); 
                }}
                title="Anexar cobrança Asaas"
                style={cobrancasList.length > 0 ? { borderColor: '#10B981', background: 'rgba(16, 185, 129, 0.06)', position: 'relative' } : { position: 'relative' }}
              >
                <div className="ad-nc-attach-icon-wrap" style={{ background: 'rgba(16, 185, 129, 0.08)' }}>
                  <CircleDollarSign size={14} color="#10B981" style={{ filter: 'drop-shadow(0 1px 2px rgba(16, 185, 129, 0.2))' }} />
                </div>
                <span className="ad-nc-attach-label">Cobrança</span>
                {cobrancasList.length > 0 && (
                  <span style={{
                    position: 'absolute',
                    top: 3,
                    right: 5,
                    minWidth: 15,
                    height: 15,
                    padding: '0 3px',
                    borderRadius: 8,
                    background: '#10B981',
                    color: '#FFF',
                    fontSize: 9.5,
                    fontWeight: 800,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    boxShadow: '0 0 6px rgba(16, 185, 129, 0.4)'
                  }}>
                    {cobrancasList.length}
                  </span>
                )}
              </button>
            </div>

            {/* PREVIEW ANEXOS */}
            {(anexos.length > 0 || cobrancasList.length > 0 || enqueteData || autorizacaoData) && (
              <div style={{ marginTop: 10, display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(95px, 1fr))', gap: 8 }}>
                {anexos.map((anexo, i) => {
                  let name = '';
                  let url = '';
                  let mimeType = '';
                  let size: string | null = null;
                  let originalSize: string | null = null;
                  if (typeof anexo === 'string') {
                    if (anexo.startsWith('Enquete:') || anexo.startsWith('Autorização:')) return null;
                    if (anexo.endsWith('|report-payload')) {
                      const firstPipe = anexo.indexOf('|');
                      const lastPipe = anexo.lastIndexOf('|');
                      name = anexo.substring(0, firstPipe);
                      url = anexo.substring(firstPipe + 1, lastPipe);
                      mimeType = 'report-payload';
                    } else {
                      const parts = anexo.split('|');
                      name = parts[0];
                      url = parts[1];
                      mimeType = parts[2] || '';
                      size = parts[3] || null;
                      originalSize = parts[4] || null;
                    }
                  } else {
                    name = String(anexo);
                  }
                  if (name.startsWith('Enquete:') || mimeType === 'enquete' || name.startsWith('Autorização:') || mimeType === 'autorizacao' || name.startsWith('Cobrança:') || name.startsWith('Cobranca:') || mimeType === 'cobranca') return null;
                  const isImg = mimeType.startsWith('image/') || (url && url.startsWith('data:image')) || /\.(jpg|jpeg|png|webp|gif)$/i.test(name);
                  
                  // Calcular redução obtida com a compressão automática
                  const bytes = size ? parseInt(size, 10) : 0;
                  const origBytes = originalSize ? parseInt(originalSize, 10) : 0;
                  const showSavings = origBytes > bytes && bytes > 0;
                  const savingsPercent = showSavings ? Math.round(((origBytes - bytes) / origBytes) * 100) : 0;

                  return (
                    <div 
                      key={i} 
                      onClick={() => setPreviewAttachment({ url, type: mimeType, name })}
                      style={{ 
                        background: '#FFF', 
                        border: '1px solid #E2E8F0', 
                        borderRadius: 12, 
                        padding: 6, 
                        position: 'relative', 
                        display: 'flex', 
                        flexDirection: 'column', 
                        alignItems: 'center', 
                        gap: 4,
                        cursor: 'pointer',
                        transition: 'all 0.2s ease'
                      }}
                      onMouseEnter={e => { e.currentTarget.style.borderColor = '#6D5DF6'; e.currentTarget.style.boxShadow = '0 4px 12px rgba(109, 93, 246, 0.08)'; }}
                      onMouseLeave={e => { e.currentTarget.style.borderColor = '#E2E8F0'; e.currentTarget.style.boxShadow = 'none'; }}
                    >
                      <div style={{ width: '100%', aspectRatio: '1/1', borderRadius: 8, background: '#F8FAFC', overflow: 'hidden', position: 'relative', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                        {isImg ? (
                          <Image src={url} alt="Capa" fill style={{ objectFit: 'cover' }} />
                        ) : (
                          <FileText size={26} color="#94A3B8" />
                        )}
                        <button 
                          onClick={(e) => { e.preventDefault(); e.stopPropagation(); setAnexos(anexos.filter(a => a !== anexo)); }}
                          style={{ position: 'absolute', top: -4, right: -4, width: 20, height: 20, background: '#EF4444', color: '#FFF', borderRadius: '50%', border: '2px solid #FFF', display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer', zIndex: 10, boxShadow: '0 2px 4px rgba(0,0,0,0.1)' }}
                        >
                          <X size={12} />
                        </button>
                      </div>
                      <div style={{ fontSize: 10.5, fontWeight: 600, color: '#475569', width: '100%', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', textAlign: 'center' }} title={name}>{name}</div>
                      {mimeType !== 'report-payload' && (
                        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 1, marginTop: -2 }}>
                          <div style={{ fontSize: 9.5, color: '#94A3B8', fontWeight: 500 }}>
                            <AttachmentSize url={url} initialSize={size} />
                          </div>
                          {showSavings && (
                            <span style={{ fontSize: 8.5, color: '#10B981', fontWeight: 700, background: '#ECFDF5', padding: '1px 3px', borderRadius: 3 }}>
                              -{savingsPercent}%
                            </span>
                          )}
                        </div>
                      )}
                    </div>
                  )
                })}

                {/* Enquete Anexada visualmente */}
                {enqueteData && (
                  <div 
                    onClick={() => setShowEnqueteModal(true)}
                    style={{
                      position: 'relative',
                      minHeight: 82,
                      background: 'linear-gradient(135deg, rgba(245, 158, 11, 0.08) 0%, rgba(217, 119, 6, 0.04) 100%)',
                      border: '1.5px solid #F59E0B',
                      borderRadius: 12,
                      padding: '8px 10px',
                      display: 'flex',
                      flexDirection: 'column',
                      justifyContent: 'center',
                      cursor: 'pointer',
                      transition: 'all 0.2s',
                      boxShadow: '0 2px 8px rgba(245, 158, 11, 0.1)'
                    }}
                    title="Clique para editar a enquete"
                  >
                     <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 2 }}>
                       <div style={{ fontSize: 9.5, fontWeight: 800, color: '#D97706', display: 'flex', alignItems: 'center', gap: 4 }}>
                         <Vote size={11} /> ENQUETE
                       </div>
                       <span style={{ fontSize: 8.5, fontWeight: 700, color: '#D97706', background: 'rgba(245, 158, 11, 0.15)', padding: '1px 4px', borderRadius: 3 }}>
                         {enqueteData.opcoes?.length || 0} opções
                       </span>
                     </div>
                     <div style={{ fontSize: 11.5, fontWeight: 700, color: '#0F172A', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                       {enqueteData.pergunta}
                     </div>
                     <div style={{ fontSize: 9.5, fontWeight: 600, color: '#B45309', marginTop: 2 }}>
                       {enqueteData.tipo === 'unica' ? 'Escolha única' : 'Múltipla escolha'} {enqueteData.anonima ? '• Anônima' : ''}
                     </div>
                     <button 
                        onClick={(e) => { 
                          e.preventDefault(); 
                          e.stopPropagation(); 
                          setEnqueteData(null); 
                          setAnexos(anexos.filter(a => !String(a).startsWith('Enquete:'))); 
                        }}
                        style={{ position: 'absolute', top: -5, right: -5, width: 20, height: 20, background: '#EF4444', color: '#FFF', borderRadius: '50%', border: '2px solid #FFF', display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer', zIndex: 10 }}
                        title="Remover enquete"
                      >
                        <X size={11} />
                      </button>
                  </div>
                )}

                {/* Autorização Anexada visualmente */}
                {autorizacaoData && (
                  <div 
                    onClick={() => setShowAutorizacaoModal(true)}
                    style={{
                      position: 'relative',
                      minHeight: 82,
                      background: 'linear-gradient(135deg, rgba(16, 185, 129, 0.08) 0%, rgba(5, 150, 105, 0.04) 100%)',
                      border: '1.5px solid #10B981',
                      borderRadius: 12,
                      padding: '8px 10px',
                      display: 'flex',
                      flexDirection: 'column',
                      justifyContent: 'center',
                      cursor: 'pointer',
                      transition: 'all 0.2s',
                      boxShadow: '0 2px 8px rgba(16, 185, 129, 0.1)'
                    }}
                    title="Clique para editar a autorização"
                  >
                     <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 2 }}>
                       <div style={{ fontSize: 9.5, fontWeight: 800, color: '#047857', display: 'flex', alignItems: 'center', gap: 4 }}>
                         <FileCheck2 size={11} /> AUTORIZAÇÃO
                       </div>
                       <span style={{ fontSize: 8.5, fontWeight: 700, color: '#047857', background: 'rgba(16, 185, 129, 0.15)', padding: '1px 4px', borderRadius: 3 }}>
                         {autorizacaoData.opcoes?.length || 2} opções
                       </span>
                     </div>
                     <div style={{ fontSize: 11.5, fontWeight: 700, color: '#0F172A', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                       {autorizacaoData.titulo}
                     </div>
                     <div style={{ fontSize: 9.5, fontWeight: 600, color: '#059669', marginTop: 2, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                       {autorizacaoData.localEvento ? `📍 ${autorizacaoData.localEvento}` : 'Termo com Assinatura'}
                     </div>
                     <button 
                        onClick={(e) => { 
                          e.preventDefault(); 
                          e.stopPropagation(); 
                          setAutorizacaoData(null); 
                          setAnexos(anexos.filter(a => !String(a).startsWith('Autorização:'))); 
                        }}
                        style={{ position: 'absolute', top: -5, right: -5, width: 20, height: 20, background: '#EF4444', color: '#FFF', borderRadius: '50%', border: '2px solid #FFF', display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer', zIndex: 10 }}
                        title="Remover autorização"
                      >
                        <X size={11} />
                      </button>
                  </div>
                )}
                
                {/* Cobranças Anexadas visualmente na mesma lista */}
                {cobrancasList.map((cob, idx) => (
                  <div 
                    key={cob.id || idx} 
                    onClick={() => {
                      setEditingCobrancaId(cob.id);
                      setCobrancaInput({ titulo: cob.titulo, valor: cob.valor, vencimento: cob.vencimento });
                      setShowCobrancaModal(true);
                    }}
                    style={{ 
                      position: 'relative', 
                      minHeight: 82, 
                      background: 'linear-gradient(135deg, rgba(16, 185, 129, 0.08) 0%, rgba(5, 150, 105, 0.04) 100%)', 
                      border: '1.5px solid #10B981', 
                      borderRadius: 12, 
                      padding: '8px 10px', 
                      display: 'flex', 
                      flexDirection: 'column', 
                      justifyContent: 'center', 
                      cursor: 'pointer',
                      transition: 'all 0.2s',
                      boxShadow: '0 2px 8px rgba(16, 185, 129, 0.1)'
                    }}
                    title="Clique para editar esta cobrança"
                  >
                     <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 2 }}>
                       <div style={{ fontSize: 9.5, fontWeight: 800, color: '#047857', display: 'flex', alignItems: 'center', gap: 4 }}>
                         <CircleDollarSign size={11} /> COBRANÇA {cobrancasList.length > 1 ? `#${idx + 1}` : ''}
                       </div>
                       {cob.vencimento && (
                         <span style={{ fontSize: 8.5, fontWeight: 700, color: '#047857', background: 'rgba(16, 185, 129, 0.15)', padding: '1px 4px', borderRadius: 3 }}>
                           {cob.vencimento.split('-').reverse().join('/')}
                         </span>
                       )}
                     </div>
                     <div style={{ fontSize: 11.5, fontWeight: 700, color: '#0F172A', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                       {cob.titulo || 'Cobrança sem título'}
                     </div>
                     <div style={{ fontSize: 12.5, fontWeight: 800, color: '#065F46', marginTop: 2 }}>
                       R$ {cob.valor ? Number(cob.valor.replace(',', '.')).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : '0,00'}
                     </div>
                     <button 
                        onClick={(e) => { 
                          e.preventDefault(); 
                          e.stopPropagation(); 
                          setCobrancasList(prev => prev.filter(c => c.id !== cob.id)); 
                        }}
                        style={{ position: 'absolute', top: -5, right: -5, width: 20, height: 20, background: '#EF4444', color: '#FFF', borderRadius: '50%', border: '2px solid #FFF', display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer', zIndex: 10 }}
                        title="Remover cobrança"
                      >
                        <X size={11} />
                      </button>
                  </div>
                ))}
              </div>
            )}

            {isUploading && (
              <div style={{ marginTop: 10, display: 'flex', alignItems: 'center', gap: 10, background: '#F5F3FF', padding: '10px 14px', borderRadius: 12 }}>
                 <div style={{ width: 18, height: 18, borderRadius: 9, border: '2px solid #C4B5FD', borderTopColor: '#6D5DF6', animation: 'spin 1s linear infinite' }} />
                 <span style={{ fontSize: 13, fontWeight: 600, color: '#6D5DF6' }}>{uploadingText || 'Enviando arquivo...'} {uploadProgress}%</span>
              </div>
            )}
          </div>
        </div>

        {/* FOOTER */}
        <div className="ad-nc-footer">
          <button 
            className="ad-nc-footer-btn ad-nc-btn-secondary" 
            style={{ flexDirection: 'column', gap: 2, opacity: isSubmitting ? 0.6 : 1 }}
            disabled={isSubmitting}
            onClick={() => handleAction(true)}
          >
            <Save size={16} color="#64748B" />
            <span style={{ color: '#0F172A', fontSize: 11.5 }}>Rascunho</span>
          </button>

          <button 
            className="ad-nc-footer-btn ad-nc-btn-secondary" 
            style={{ flexDirection: 'column', gap: 2, opacity: isSubmitting ? 0.6 : 1 }}
            disabled={isSubmitting}
            onClick={() => {
              if (!dataAgendamento) {
                 const nowLocal = new Date();
                 nowLocal.setHours(nowLocal.getHours() + 24);
                 const localString = nowLocal.getFullYear() + '-' + 
                   String(nowLocal.getMonth() + 1).padStart(2, '0') + '-' + 
                   String(nowLocal.getDate()).padStart(2, '0') + 'T' + 
                   String(nowLocal.getHours()).padStart(2, '0') + ':' + 
                   String(nowLocal.getMinutes()).padStart(2, '0');
                 setTempAgendamento(localString);
              } else {
                 setTempAgendamento(dataAgendamento);
              }
              setShowScheduleModal(true);
            }}
          >
            <Calendar size={16} color="#6D5DF6" />
            <span style={{ color: '#0F172A', fontSize: 11.5 }}>{dataAgendamento ? 'Agendado' : 'Agendar'}</span>
          </button>
          
          <button 
            className="ad-nc-footer-btn" 
            style={{
              background: 'linear-gradient(135deg, #6D5DF6 0%, #8B5CF6 100%)',
              color: 'white', border: 'none', boxShadow: '0 4px 12px rgba(109, 93, 246, 0.3)',
              opacity: isSubmitting ? 0.6 : 1
            }}
            disabled={isSubmitting}
            onClick={() => handleAction(false)}
          >
            {isUploading || isSubmitting ? (
              <div style={{ width: 16, height: 16, borderRadius: 8, border: '2px solid rgba(255,255,255,0.3)', borderTopColor: '#fff', animation: 'spin 1s linear infinite' }} />
            ) : (
              <SendIcon size={16} fill="currentColor" />
            )}
            <span style={{ fontSize: 13.5 }}>{isSubmitting ? 'Enviando...' : 'Enviar'}</span>
          </button>
        </div>

        {/* SCHEDULE MODAL */}
        <AnimatePresence>
          {showScheduleModal && (
            <motion.div 
              initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
              style={{ position: 'absolute', inset: 0, background: 'rgba(15,23,42,0.4)', zIndex: 1000, display: 'flex', alignItems: 'flex-end', justifyContent: 'center' }}
              onClick={() => setShowScheduleModal(false)}
            >
              <motion.div 
                initial={{ y: '100%' }} animate={{ y: 0 }} exit={{ y: '100%' }}
                transition={{ type: 'spring', damping: 25, stiffness: 300 }}
                style={{ width: '100%', background: '#FFF', borderTopLeftRadius: 28, borderTopRightRadius: 28, padding: 24, paddingBottom: 40 }}
                onClick={e => e.stopPropagation()}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 24 }}>
                  <h3 style={{ fontSize: 18, fontWeight: 800, margin: 0, color: '#0F172A' }}>Agendar Envio</h3>
                  <button onClick={() => setShowScheduleModal(false)} style={{ background: '#F1F5F9', border: 'none', width: 32, height: 32, borderRadius: 16, display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer' }}><X size={16} color="#64748B" /></button>
                </div>
                
                <label style={{ display: 'block', fontSize: 14, fontWeight: 700, color: '#0F172A', marginBottom: 8 }}>Data e Hora</label>
                <input 
                  type="datetime-local" 
                  className="ad-nc-input"
                  style={{ background: '#F8FAFC', padding: '16px', borderRadius: 16, border: '1px solid #E2E8F0', marginBottom: 24 }}
                  value={tempAgendamento} 
                  onChange={e => setTempAgendamento(e.target.value)} 
                />
                
                <div style={{ display: 'flex', gap: 12 }}>
                  <button 
                    onClick={() => { setDataAgendamento(''); setShowScheduleModal(false); }}
                    style={{ flex: 1, height: 48, borderRadius: 16, background: '#F1F5F9', color: '#64748B', fontWeight: 700, border: 'none', cursor: 'pointer' }}
                  >
                    Remover Agendamento
                  </button>
                  <button 
                    onClick={() => { setDataAgendamento(tempAgendamento); setShowScheduleModal(false); }}
                    style={{ flex: 1, height: 48, borderRadius: 16, background: '#0F172A', color: 'white', fontWeight: 700, border: 'none', cursor: 'pointer' }}
                  >
                    Confirmar
                  </button>
                </div>
              </motion.div>
            </motion.div>
          )}
        </AnimatePresence>

      </motion.div>
    </div>
  )

  if (!mounted) return null;
  return createPortal(
    <>
      {modalContent}
      <ReportsSelectionModal
        isOpen={showRelsModal}
        onClose={() => setShowRelsModal(false)}
        selectedDest={selectedDest}
        currentUser={currentUser}
        allowedTurmasIds={allowedTurmasIds}
        onFillDirectly={onFillDirectly}
        onAdd={(text, payload) => {
          const stringified = JSON.stringify(payload);
          const finalAttachmentString = `${text}|payload:${stringified}|report-payload`;
          setAnexos(prev => [...prev, finalAttachmentString]);
          // Não precisa fechar aqui, o ReportsSelectionModal chama onClose internamente no handleFinish
        }}
      />
      {/* MODAL DE ENQUETE */}
      <EnqueteModal
        isOpen={showEnqueteModal}
        onClose={() => setShowEnqueteModal(false)}
        initialData={enqueteData}
        currentUser={currentUser}
        onSave={(savedEnquete) => {
          setEnqueteData(savedEnquete);
        }}
      />
      {/* MODAL DE AUTORIZAÇÃO */}
      <AutorizacaoModal
        isOpen={showAutorizacaoModal}
        onClose={() => setShowAutorizacaoModal(false)}
        initialData={autorizacaoData}
        currentUser={currentUser}
        onSave={(savedAut) => {
          setAutorizacaoData(savedAut);
        }}
      />
      {/* MODAL DE COBRANÇA */}
      {showCobrancaModal && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.4)', zIndex: 9999999, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 24 }}>
          <motion.div initial={{ scale: 0.95, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} className="card" style={{ width: '100%', maxWidth: 400, background: '#FFF', borderRadius: 24, padding: 24 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 20 }}>
              <div style={{ display: 'flex', flexDirection: 'column' }}>
                <h3 style={{ fontSize: 18, fontWeight: 800, margin: 0, color: '#0F172A' }}>
                  {editingCobrancaId ? 'Editar Cobrança' : 'Anexar Cobrança'} (Asaas)
                </h3>
                {cobrancasList.length > 0 && !editingCobrancaId && (
                  <span style={{ fontSize: 12, color: '#64748B', fontWeight: 500, marginTop: 2 }}>
                    Já existem {cobrancasList.length} cobrança(s) anexada(s)
                  </span>
                )}
              </div>
              <button 
                onClick={() => {
                  setShowCobrancaModal(false);
                  setEditingCobrancaId(null);
                  setCobrancaInput({ titulo: '', valor: '', vencimento: '' });
                }} 
                className="btn btn-ghost btn-circle btn-sm"
              >
                <X size={18}/>
              </button>
            </div>
            
            <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
              <div>
                <label style={{ display: 'block', fontSize: 13, fontWeight: 600, color: '#475569', marginBottom: 6 }}>Título da Cobrança</label>
                <input 
                  type="text" 
                  className="input" 
                  placeholder="Ex: Taxa de Material Didático" 
                  value={cobrancaInput.titulo} 
                  onChange={e => setCobrancaInput({...cobrancaInput, titulo: e.target.value})} 
                  style={{ width: '100%', padding: '12px 16px', background: '#F8FAFC', border: '1px solid #E2E8F0', borderRadius: 12 }} 
                />
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
                <div>
                  <label style={{ display: 'block', fontSize: 13, fontWeight: 600, color: '#475569', marginBottom: 6 }}>Valor (R$)</label>
                  <input 
                    type="number" 
                    step="0.01" 
                    className="input" 
                    placeholder="0.00" 
                    value={cobrancaInput.valor} 
                    onChange={e => setCobrancaInput({...cobrancaInput, valor: e.target.value})} 
                    style={{ width: '100%', padding: '12px 16px', background: '#F8FAFC', border: '1px solid #E2E8F0', borderRadius: 12 }} 
                  />
                </div>
                <div>
                  <label style={{ display: 'block', fontSize: 13, fontWeight: 600, color: '#475569', marginBottom: 6 }}>Vencimento</label>
                  <input 
                    type="date" 
                    className="input" 
                    value={cobrancaInput.vencimento} 
                    onChange={e => setCobrancaInput({...cobrancaInput, vencimento: e.target.value})} 
                    style={{ width: '100%', padding: '12px 16px', background: '#F8FAFC', border: '1px solid #E2E8F0', borderRadius: 12 }} 
                  />
                </div>
              </div>
              
              <div style={{ padding: 12, background: '#ECFDF5', color: '#065F46', fontSize: 13, borderRadius: 12, marginTop: 8 }}>
                <strong>Aviso:</strong> A cobrança será gerada dinamicamente quando a família inserir o CPF no aplicativo.
              </div>

              <button 
                className="btn btn-primary" 
                style={{ width: '100%', marginTop: 8, padding: 16, background: '#10B981', border: 0, borderRadius: 12, color: '#fff', fontWeight: 700, cursor: 'pointer' }}
                onClick={() => {
                  if(!cobrancaInput.titulo || !cobrancaInput.valor || !cobrancaInput.vencimento) {
                    alert("Preencha todos os campos da cobrança!");
                    return;
                  }
                  if (editingCobrancaId) {
                    setCobrancasList(prev => prev.map(c => c.id === editingCobrancaId ? { ...c, ...cobrancaInput } : c));
                  } else {
                    const newId = 'cob_' + Date.now() + '_' + Math.random().toString(36).slice(2, 7);
                    setCobrancasList(prev => [...prev, { id: newId, ...cobrancaInput }]);
                  }
                  setShowCobrancaModal(false);
                  setEditingCobrancaId(null);
                  setCobrancaInput({ titulo: '', valor: '', vencimento: '' });
                }}
              >
                {editingCobrancaId ? 'Salvar Alterações' : 'Anexar Cobrança'}
              </button>
            </div>
          </motion.div>
        </div>
      )}
      
      {/* MODAL DE PRÉ-VISUALIZAÇÃO DE ANEXO (LIGHTBOX) */}
      <AnimatePresence>
        {previewAttachment && (
          <motion.div 
            initial={{ opacity: 0 }} 
            animate={{ opacity: 1 }} 
            exit={{ opacity: 0 }}
            onClick={() => setPreviewAttachment(null)}
            style={{ 
              position: 'fixed', 
              inset: 0, 
              background: 'rgba(15, 23, 42, 0.75)', 
              backdropFilter: 'blur(8px)', 
              zIndex: 99999999, 
              display: 'flex', 
              alignItems: 'center', 
              justifyContent: 'center', 
              padding: 24 
            }}
          >
            <motion.div 
              initial={{ scale: 0.95, y: 20 }} 
              animate={{ scale: 1, y: 0 }} 
              exit={{ scale: 0.95, y: 20 }}
              onClick={(e) => e.stopPropagation()}
              style={{ 
                background: '#FFF', 
                borderRadius: 24, 
                padding: 24, 
                width: '100%', 
                maxWidth: '900px', 
                maxHeight: '90vh', 
                display: 'flex', 
                flexDirection: 'column', 
                gap: 16,
                boxShadow: '0 20px 25px -5px rgba(0, 0, 0, 0.1), 0 10px 10px -5px rgba(0, 0, 0, 0.04)',
                position: 'relative'
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderBottom: '1px solid #F1F5F9', paddingBottom: 16 }}>
                <div style={{ fontWeight: 800, fontSize: 16, color: '#0F172A', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', maxWidth: '80%' }}>
                  {previewAttachment.name}
                </div>
                <button 
                  onClick={() => setPreviewAttachment(null)} 
                  style={{ 
                    width: 32, 
                    height: 32, 
                    borderRadius: '50%', 
                    background: '#F1F5F9', 
                    border: 'none', 
                    display: 'flex', 
                    alignItems: 'center', 
                    justifyContent: 'center', 
                    cursor: 'pointer',
                    color: '#64748B',
                    transition: 'all 0.2s'
                  }}
                  onMouseEnter={(e) => { e.currentTarget.style.background = '#E2E8F0'; e.currentTarget.style.color = '#0F172A'; }}
                  onMouseLeave={(e) => { e.currentTarget.style.background = '#F1F5F9'; e.currentTarget.style.color = '#64748B'; }}
                >
                  <X size={18} />
                </button>
              </div>

              <div style={{ flex: 1, overflow: 'auto', display: 'flex', alignItems: 'center', justifyContent: 'center', minHeight: '350px', maxHeight: 'calc(90vh - 120px)', background: '#F8FAFC', borderRadius: 16, padding: 8 }}>
                {previewAttachment.type.startsWith('image/') ? (
                  <img 
                    src={previewAttachment.url} 
                    alt={previewAttachment.name} 
                    style={{ maxWidth: '100%', maxHeight: 'calc(90vh - 140px)', objectFit: 'contain', borderRadius: 12 }} 
                  />
                ) : previewAttachment.type.startsWith('video/') ? (
                  <video 
                    src={previewAttachment.url} 
                    controls 
                    autoPlay
                    style={{ maxWidth: '100%', maxHeight: 'calc(90vh - 140px)', borderRadius: 12 }} 
                  />
                ) : previewAttachment.type.includes('pdf') ? (
                  <iframe 
                    src={previewAttachment.url} 
                    style={{ width: '100%', height: 'calc(90vh - 140px)', border: 'none', borderRadius: 12 }} 
                    title={previewAttachment.name}
                  />
                ) : (
                  <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 12, padding: 24 }}>
                    <FileText size={64} color="#94A3B8" />
                    <span style={{ fontSize: 14, color: '#64748B', fontWeight: 600 }}>Visualização não disponível para este tipo de arquivo</span>
                    <a 
                      href={previewAttachment.url} 
                      download={previewAttachment.name} 
                      target="_blank" 
                      rel="noopener noreferrer" 
                      style={{ padding: '10px 20px', background: '#6D5DF6', color: '#FFF', borderRadius: 12, fontWeight: 700, textDecoration: 'none', marginTop: 8 }}
                    >
                      Download do Arquivo
                    </a>
                  </div>
                )}
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </>, 
    document.body
  );
}
