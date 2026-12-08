function getAuthorMetaFromAnexos(anexos: unknown): Record<string, any> | null {
  if (!Array.isArray(anexos)) return null;
  const item = anexos.find((a: any) => typeof a === 'object' && a !== null && a.__author__);
  return item?.__author__ || null;
}

function expandIdVariants(rawId?: string | null): string[] {
  const trimmed = String(rawId || '').trim();
  if (!trimmed) return [];
  const lower = trimmed.toLowerCase();
  const clean = lower.replace(/^(?:f_|a_|r_|resp_|_alu)/i, '');
  return clean && clean !== lower ? [lower, clean] : [lower];
}

export interface DeleteRespostaAuthParams {
  user: {
    id?: string | null;
    email?: string | null;
    app_metadata?: Record<string, any> | null;
  };
  msg: {
    remetente_id?: string | null;
    is_admin?: boolean | null;
    anexos?: unknown;
  };
  isStaff: boolean;
  canViewAllThreads: boolean;
  dbUser?: {
    id?: string | null;
    dados?: Record<string, any> | null;
  } | null;
  authAlunoIds?: Iterable<string>;
  authRespIds?: Iterable<string>;
}

/**
 * Authorizes deletion of a `comunicados_respostas` row:
 * - Staff with moderation visibility (`canViewAllThreads`) can delete any message.
 * - Family/students (`!isStaff`) can NEVER delete staff/admin replies (`msg.is_admin === true`).
 * - When `__author__` metadata is present, strictly validates authorship so one parent
 *   cannot delete another parent's or student's message on the same student thread.
 * - For legacy rows without `__author__`, falls back to authoritative family/staff IDs.
 */
export function canUserDeleteComunicadoResposta({
  user,
  msg,
  isStaff,
  canViewAllThreads,
  dbUser,
  authAlunoIds,
  authRespIds,
}: DeleteRespostaAuthParams): boolean {
  if (canViewAllThreads) {
    return true;
  }

  if (!isStaff && Boolean(msg?.is_admin)) {
    return false;
  }

  const userId = String(user?.id || '').trim();
  const userEmail = String(user?.email || '').toLowerCase().trim();
  const dbUserId = dbUser?.id ? String(dbUser.id).trim() : '';
  const dbColabId = String(dbUser?.dados?.colaborador_id || dbUser?.dados?.uid_legacy || '').trim();

  const respIds = new Set<string>(
    [
      ...(authRespIds ? Array.from(authRespIds) : []),
      ...(user?.app_metadata?.responsavel_id ? [String(user.app_metadata.responsavel_id)] : []),
    ]
      .map(v => String(v).trim())
      .filter(Boolean)
  );

  const alunoIds = new Set<string>(
    [
      ...(authAlunoIds ? Array.from(authAlunoIds) : []),
      ...(user?.app_metadata?.aluno_id ? [String(user.app_metadata.aluno_id)] : []),
    ]
      .map(v => String(v).trim())
      .filter(Boolean)
  );

  const authorMeta = getAuthorMetaFromAnexos(msg?.anexos);
  const mAuthId = String(authorMeta?.auth_id || '').trim();
  const mId = String(authorMeta?.id || '').trim();
  const mRespId = String(authorMeta?.responsavel_id || '').trim();
  const mEmail = String(authorMeta?.email || '').toLowerCase().trim();
  const hasAuthorIdentity = Boolean(mAuthId || mRespId || mEmail || mId);

  if (hasAuthorIdentity) {
    if (mAuthId && userId && mAuthId === userId) return true;
    if (mId && userId && mId === userId) return true;
    if (mEmail && userEmail && mEmail === userEmail) return true;
    if (!isStaff && mRespId && respIds.has(mRespId)) return true;
    if (isStaff) {
      if (dbUserId && (mId === dbUserId || mAuthId === dbUserId)) return true;
      if (dbColabId && (mId === dbColabId || mAuthId === dbColabId)) return true;
    }
    return false;
  }

  // Fallback for legacy messages stored without __author__ metadata
  const legacyAllowedIds = new Set<string>();
  expandIdVariants(userId).forEach(v => legacyAllowedIds.add(v));

  if (isStaff) {
    expandIdVariants(dbUserId).forEach(v => legacyAllowedIds.add(v));
    expandIdVariants(dbColabId).forEach(v => legacyAllowedIds.add(v));
  } else {
    alunoIds.forEach(id => expandIdVariants(id).forEach(v => legacyAllowedIds.add(v)));
    respIds.forEach(id => expandIdVariants(id).forEach(v => legacyAllowedIds.add(v)));
  }

  return expandIdVariants(msg?.remetente_id).some(v => legacyAllowedIds.has(v));
}

/**
 * Authorizes `remetente_id` on POST `/api/comunicados_respostas` so family/student
 * accounts can only post into threads belonging to their own authorized student/responsável IDs.
 */
export function canUserPostAsRemetente({
  user,
  remetenteId,
  isStaff,
  authAlunoIds,
  authRespIds,
}: {
  user: { id?: string | null; app_metadata?: Record<string, any> | null };
  remetenteId: string;
  isStaff: boolean;
  authAlunoIds?: Iterable<string>;
  authRespIds?: Iterable<string>;
}): boolean {
  if (isStaff) return true;

  const allowed = new Set<string>();
  expandIdVariants(user?.id).forEach(v => allowed.add(v));
  expandIdVariants(user?.app_metadata?.aluno_id).forEach(v => allowed.add(v));
  expandIdVariants(user?.app_metadata?.responsavel_id).forEach(v => allowed.add(v));
  if (authAlunoIds) {
    for (const id of authAlunoIds) expandIdVariants(id).forEach(v => allowed.add(v));
  }
  if (authRespIds) {
    for (const id of authRespIds) expandIdVariants(id).forEach(v => allowed.add(v));
  }

  return expandIdVariants(remetenteId).some(v => allowed.has(v));
}
