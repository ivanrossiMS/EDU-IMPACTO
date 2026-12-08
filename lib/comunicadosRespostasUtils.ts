export interface RespostaAuthorMeta {
  id?: string | null;
  auth_id?: string | null;
  responsavel_id?: string | null;
  email?: string | null;
  nome?: string | null;
  foto?: string | null;
}

/**
 * Extracts attachment URLs from raw `anexos` entries, ignoring internal
 * `__author__` and `__reactions__` metadata objects.
 */
export function extractRespostaAttachmentUrls(anexos: unknown): string[] {
  if (!Array.isArray(anexos)) return [];
  const urls: string[] = [];

  for (const item of anexos) {
    if (typeof item === 'object' && item !== null) {
      const obj = item as Record<string, unknown>;
      if (obj.__reactions__ || obj.__author__) continue;
      if (typeof obj.url === 'string' && obj.url.trim()) {
        urls.push(obj.url.trim());
      }
      continue;
    }

    if (typeof item === 'string' && item.trim()) {
      const trimmed = item.trim();
      if (trimmed.includes('|')) {
        const parts = trimmed.split('|');
        const urlPart = (parts[1] || '').trim();
        if (urlPart) urls.push(urlPart);
      } else {
        urls.push(trimmed);
      }
    }
  }

  return urls;
}

export function getAuthorMetaFromAnexos(anexos: unknown): RespostaAuthorMeta | null {
  if (!Array.isArray(anexos)) return null;
  const item = anexos.find((a: any) => typeof a === 'object' && a !== null && a.__author__);
  return item?.__author__ || null;
}

/**
 * Normalizes a `comunicados_respostas` row by stripping internal metadata
 * objects (`__author__`, `__reactions__`) from `anexos` and exposing
 * clean `anexos`, `reacoes`, `autor_foto`, and `autor_id`.
 */
export function sanitizeComunicadoResposta<T extends Record<string, any>>(row: T): T & {
  anexos: any[];
  reacoes: any[];
  autor_foto: string | null;
  autor_id: string | null;
} {
  const rawAnexos = Array.isArray(row?.anexos) ? row.anexos : [];
  let reacoes = Array.isArray(row?.reacoes) ? row.reacoes : [];

  if (reacoes.length === 0 && rawAnexos.length > 0) {
    const rxItem = rawAnexos.find((a: any) => typeof a === 'object' && a !== null && a.__reactions__);
    if (rxItem && Array.isArray(rxItem.__reactions__)) {
      reacoes = rxItem.__reactions__;
    }
  }

  const authorMeta = getAuthorMetaFromAnexos(rawAnexos);

  const cleanAnexos = rawAnexos.filter(
    (a: any) => !(typeof a === 'object' && a !== null && (a.__reactions__ || a.__author__))
  );

  return {
    ...row,
    anexos: cleanAnexos,
    reacoes,
    autor_foto: row?.autor_foto ?? authorMeta?.foto ?? null,
    autor_id: row?.autor_id ?? authorMeta?.id ?? null,
  };
}

export interface ParsedRespostaAnexo {
  name: string;
  url: string;
  mime: string;
  size: number | null;
}

export function parseRespostaAnexo(anexoData: unknown): ParsedRespostaAnexo | null {
  if (!anexoData) return null;

  if (typeof anexoData === 'object') {
    const obj = anexoData as Record<string, any>;
    const url = String(obj.url || '').trim();
    if (!url) return null;
    const rawSize = obj.size ?? obj.tamanho;
    const parsedSize = typeof rawSize === 'number' ? rawSize : (rawSize ? parseInt(String(rawSize), 10) : NaN);
    return {
      name: String(obj.nome || obj.name || '').trim(),
      url,
      mime: String(obj.mime || (obj.type === 'image' ? 'image/jpeg' : '')).trim(),
      size: Number.isFinite(parsedSize) ? parsedSize : null,
    };
  }

  const str = String(anexoData).trim();
  if (!str) return null;

  if (str.includes('|')) {
    const parts = str.split('|');
    const name = (parts[0] || '').trim();
    const url = (parts[1] || '').trim();
    const mime = (parts[2] || '').trim();
    const parsedSize = parts[3] ? parseInt(parts[3], 10) : NaN;
    if (!url) return null;
    return {
      name,
      url,
      mime,
      size: Number.isFinite(parsedSize) ? parsedSize : null,
    };
  }

  let inferredName = '';
  try {
    const cleanPath = str.split('?')[0].split('#')[0];
    const lastSegment = cleanPath.split('/').pop() || '';
    const decoded = decodeURIComponent(lastSegment);
    inferredName = decoded.replace(/^\d{10,15}_/, '');
  } catch {
    inferredName = '';
  }

  return {
    name: inferredName,
    url: str,
    mime: '',
    size: null,
  };
}

export function detectAttachmentMediaType(
  url: string,
  name = '',
  mime = ''
): 'image' | 'video' | 'pdf' | 'file' {
  const cleanUrl = String(url || '').split('?')[0].split('#')[0].toLowerCase();
  const cleanName = String(name || '').toLowerCase();
  const lowerMime = String(mime || '').toLowerCase();

  if (lowerMime === 'application/pdf' || cleanUrl.endsWith('.pdf') || cleanName.endsWith('.pdf')) {
    return 'pdf';
  }

  if (
    lowerMime.startsWith('video/') ||
    /\.(mp4|mov|webm|m4v|3gp|mkv)$/i.test(cleanUrl) ||
    /\.(mp4|mov|webm|m4v|3gp|mkv)$/i.test(cleanName)
  ) {
    return 'video';
  }

  if (
    String(url || '').startsWith('data:image/') ||
    lowerMime.startsWith('image/') ||
    /\.(jpg|jpeg|png|webp|gif|heic|heif|bmp|avif)$/i.test(cleanUrl) ||
    /\.(jpg|jpeg|png|webp|gif|heic|heif|bmp|avif)$/i.test(cleanName)
  ) {
    return 'image';
  }

  return 'file';
}

export function buildAttachmentViewerItem(
  anexoData: unknown,
  fallbackName = 'Anexo'
): { type: 'image' | 'video' | 'pdf' | 'file'; url: string; fileName: string; fileSize?: number } | null {
  const parsed = parseRespostaAnexo(anexoData);
  if (!parsed?.url) return null;
  const type = detectAttachmentMediaType(parsed.url, parsed.name, parsed.mime);
  return {
    type,
    url: parsed.url,
    fileName: parsed.name || fallbackName,
    ...(parsed.size ? { fileSize: parsed.size } : {}),
  };
}
