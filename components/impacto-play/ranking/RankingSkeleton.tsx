'use client'

import React from 'react'

export function RankingSkeleton() {
  return (
    <div
      className="play-ranking-skeleton space-y-6"
      aria-busy="true"
      aria-hidden="true"
      inert
    >
      {/* Hero Skeleton */}
      <div className="play-card rounded-[2rem] p-6 sm:p-8 flex flex-col lg:flex-row justify-between gap-6">
        <div className="space-y-4 flex-1">
          <div className="play-skeleton-block h-6 w-40 rounded-full" />
          <div className="play-skeleton-block h-10 w-72 max-w-full rounded-2xl" />
          <div className="play-skeleton-block h-4 w-96 max-w-full rounded-lg" />
          <div className="flex flex-wrap gap-2.5 pt-2">
            {[1, 2, 3, 4].map(i => (
              <div key={i} className="play-skeleton-block h-12 w-32 rounded-2xl" />
            ))}
          </div>
        </div>
        <div className="play-skeleton-block h-44 w-full lg:w-80 rounded-3xl shrink-0" />
      </div>

      {/* Toolbar Skeleton */}
      <div className="play-card rounded-3xl p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex gap-2">
          <div className="play-skeleton-block h-10 w-48 rounded-2xl" />
          <div className="play-skeleton-block h-10 w-44 rounded-2xl" />
        </div>
        <div className="play-skeleton-block h-10 w-64 rounded-2xl" />
      </div>

      {/* Podium Skeleton */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4 items-end">
        <div className="play-card rounded-[2rem] p-6 h-72 flex flex-col items-center justify-center gap-3 md:order-1">
          <div className="play-skeleton-block w-20 h-20 rounded-3xl" />
          <div className="play-skeleton-block h-5 w-36 rounded-lg" />
          <div className="play-skeleton-block h-4 w-24 rounded-lg" />
        </div>
        <div className="play-card rounded-[2rem] p-6 h-84 flex flex-col items-center justify-center gap-4 md:order-2 border-amber-400/20">
          <div className="play-skeleton-block w-28 h-28 rounded-3xl" />
          <div className="play-skeleton-block h-6 w-44 rounded-lg" />
          <div className="play-skeleton-block h-5 w-28 rounded-lg" />
        </div>
        <div className="play-card rounded-[2rem] p-6 h-68 flex flex-col items-center justify-center gap-3 md:order-3">
          <div className="play-skeleton-block w-20 h-20 rounded-3xl" />
          <div className="play-skeleton-block h-5 w-36 rounded-lg" />
          <div className="play-skeleton-block h-4 w-24 rounded-lg" />
        </div>
      </div>

      {/* Rows Skeleton */}
      <div className="play-card rounded-3xl p-3 space-y-2">
        {[1, 2, 3, 4].map(i => (
          <div key={i} className="rounded-2xl p-3.5 flex items-center justify-between gap-4 bg-white/[0.02]">
            <div className="flex items-center gap-3">
              <div className="play-skeleton-block w-9 h-9 rounded-xl" />
              <div className="play-skeleton-block w-10 h-10 rounded-xl" />
              <div className="space-y-1.5">
                <div className="play-skeleton-block h-4 w-44 rounded-md" />
                <div className="play-skeleton-block h-3 w-32 rounded-md" />
              </div>
            </div>
            <div className="play-skeleton-block h-7 w-24 rounded-xl" />
          </div>
        ))}
      </div>
    </div>
  )
}
