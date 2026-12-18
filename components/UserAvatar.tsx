import React, { useEffect, useState } from 'react';
import Image from 'next/image';

import { getOptimizedUrl } from '@/lib/utils/image';
import { apiFetch } from '@/lib/api/apiClient';

// In-memory cache to share across instances and avoid duplicate requests
const photoCache: Record<string, string | null | undefined> = {};
const pendingPromises: Record<string, Promise<string | null> | undefined> = {};

function isValidUuid(uuid: string): boolean {
  const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  return uuidRegex.test(uuid);
}

async function fetchUserPhoto(userId?: string, name?: string): Promise<string | null> {
  const cacheKey = userId || `name:${name}`;
  if (photoCache[cacheKey] !== undefined) {
    return photoCache[cacheKey]!;
  }
  const pending = pendingPromises[cacheKey];
  if (pending) {
    return pending;
  }

  const promise = (async () => {
    try {
      let foto = null;

      if (userId && typeof userId === 'string' && userId.trim() !== '') {
        try {
          const res = await apiFetch(`/api/user-photo?id=${encodeURIComponent(userId)}`);
          if (res.ok) {
            const json = await res.json();
            if (json && json.foto) foto = json.foto;
          }
        } catch {
          // Falha de rede silenciosa: não gera console.error para evitar popups no dev overlay
        }
      }

      if (!foto && name && typeof name === 'string' && name.trim() !== '') {
        try {
          const res = await apiFetch(`/api/user-photo?name=${encodeURIComponent(name.trim())}`);
          if (res.ok) {
            const json = await res.json();
            if (json && json.foto) foto = json.foto;
          }
        } catch {
          // Falha de rede silenciosa
        }
      }

      if (foto) {
        photoCache[cacheKey] = foto;
        if (userId) {
          photoCache[userId] = foto;
          try {
            localStorage.setItem(`edu-profile-extra-${userId}`, JSON.stringify({ foto }));
          } catch {}
        }
        if (name) {
          photoCache[`name:${name}`] = foto;
          try {
            localStorage.setItem(`edu-profile-extra-name-${name}`, JSON.stringify({ foto }));
          } catch {}
        }
        return foto;
      }
    } catch {
      // Fallback silencioso
    } finally {
      delete pendingPromises[cacheKey];
    }
    photoCache[cacheKey] = null;
    return null;
  })();

  pendingPromises[cacheKey] = promise;
  return promise;
}

export async function resolveUserPhotoUrl(userId?: string, name?: string): Promise<string | null> {
  const cleanId = userId && userId !== 'undefined' && userId.trim() !== '' ? userId.trim() : undefined;
  const cleanName = name && name.trim() !== '' ? name.trim() : undefined;
  const cacheKey = cleanId || (cleanName ? `name:${cleanName}` : '');
  if (!cacheKey) return null;

  if (photoCache[cacheKey]) {
    return photoCache[cacheKey]!;
  }

  if (typeof window !== 'undefined') {
    try {
      const keys = [
        cleanId ? `edu-profile-extra-${cleanId}` : null,
        cleanName ? `edu-profile-extra-name-${cleanName}` : null,
      ].filter(Boolean) as string[];
      for (const k of keys) {
        const parsed = JSON.parse(localStorage.getItem(k) || 'null');
        if (parsed?.foto) {
          photoCache[cacheKey] = parsed.foto;
          return parsed.foto;
        }
      }
      if (cleanId) {
        const directPhoto = localStorage.getItem(`edu-user-photo-${cleanId}`);
        if (directPhoto && directPhoto !== 'undefined') {
          photoCache[cacheKey] = directPhoto;
          return directPhoto;
        }
      }
    } catch {}
  }

  return fetchUserPhoto(cleanId, cleanName);
}

export function UserAvatar({ 
  userId, 
  name, 
  fotoUrl,
  size = 44,
  className = "",
  style = {}
}: { 
  userId?: string, 
  name: string, 
  fotoUrl?: string | null,
  size?: number,
  className?: string,
  style?: React.CSSProperties
}) {
  const [foto, setFoto] = useState(fotoUrl || '');

  useEffect(() => {
    // Se recebeu uma fotoUrl explicitamente, usa ela
    if (fotoUrl && fotoUrl !== 'undefined') {
      setFoto(fotoUrl);
      return;
    }
    
    // Check local caches
    let foundLocal = false;
    const cacheKey = userId || `name:${name}`;
    
    if (photoCache[cacheKey]) {
      setFoto(photoCache[cacheKey]!);
      foundLocal = true;
    } else {
      try {
        const storageKey = userId ? `edu-profile-extra-${userId}` : `edu-profile-extra-name-${name}`;
        const data = JSON.parse(localStorage.getItem(storageKey) || 'null');
        if (data && data.foto) {
          setFoto(data.foto);
          photoCache[cacheKey] = data.foto;
          if (userId) photoCache[userId] = data.foto;
          if (name) photoCache[`name:${name}`] = data.foto;
          foundLocal = true;
        }
      } catch {}
    }

    // Call fallback db fetch only if not found locally
    if (!foundLocal && (userId || name)) {
      fetchUserPhoto(userId, name)
        .then((resolvedFoto) => {
          if (resolvedFoto) {
            setFoto(resolvedFoto);
          }
        })
        .catch(() => {
          // Ignora silenciosamente qualquer erro de fetch
        });
    }
  }, [userId, name, fotoUrl]);

  if (foto && foto !== 'undefined') {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img 
        src={foto} 
        alt={name} 
        loading="lazy"
        className={className}
        onError={() => {
          const failedUrl = foto;
          setFoto('');
          const cacheKey = userId || `name:${name}`;
          photoCache[cacheKey] = null;
          if (userId) photoCache[userId] = null;
          if (name) photoCache[`name:${name}`] = null;
          try {
            if (userId) {
              localStorage.removeItem(`edu-profile-extra-${userId}`);
              if (localStorage.getItem(`edu-user-photo-${userId}`)?.includes(failedUrl)) {
                localStorage.removeItem(`edu-user-photo-${userId}`);
              }
            }
            if (name) {
              localStorage.removeItem(`edu-profile-extra-name-${name}`);
            }
            const rawUser = localStorage.getItem('edu-current-user');
            if (rawUser && rawUser.includes(failedUrl)) {
              const parsed = JSON.parse(rawUser);
              if (parsed && parsed.foto === failedUrl) {
                delete parsed.foto;
                localStorage.setItem('edu-current-user', JSON.stringify(parsed));
              }
            }
          } catch {}
        }}
        style={{ 
          width: size, 
          height: size, 
          borderRadius: size / 2, 
          objectFit: 'cover',
          flexShrink: 0,
          ...style 
        }} 
      />
    );
  }

  const colors = [
    'linear-gradient(135deg, #6366f1 0%, #4338ca 100%)', // Indigo
    'linear-gradient(135deg, #8b5cf6 0%, #6d28d9 100%)', // Violet
    'linear-gradient(135deg, #ec4899 0%, #be185d 100%)', // Pink
    'linear-gradient(135deg, #f43f5e 0%, #e11d48 100%)', // Rose
    'linear-gradient(135deg, #f59e0b 0%, #d97706 100%)', // Amber
    'linear-gradient(135deg, #10b981 0%, #059669 100%)', // Emerald
    'linear-gradient(135deg, #3b82f6 0%, #2563eb 100%)', // Blue
  ];

  const getHash = (str: string) => {
    let hash = 0;
    for (let i = 0; i < str.length; i++) {
      hash = str.charCodeAt(i) + ((hash << 5) - hash);
    }
    return Math.abs(hash);
  };

  const initials = name ? name.split(' ').slice(0, 2).map(n => n[0]?.toUpperCase()).join('') : '?';
  const bgColor = colors[getHash(name || 'User') % colors.length];

  return (
    <div 
      className={`avatar ${className}`} 
      style={{ 
        width: size, 
        height: size, 
        borderRadius: size / 2, 
        background: bgColor, 
        color: 'white', 
        display: 'flex', 
        alignItems: 'center', 
        justifyContent: 'center', 
        fontWeight: 800, 
        fontSize: size * 0.4,
        flexShrink: 0,
        textShadow: '0 1px 2px rgba(0,0,0,0.2)',
        ...style 
      }}
    >
      {initials}
    </div>
  );
}

