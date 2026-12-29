'use client'

import React from 'react'

export function RankingSkeleton() {
  return (
    <div
      className="play-ranking-skeleton space-y-5"
      aria-busy="true"
      aria-hidden="true"
      inert
    >
      {/* Hero Skeleton */}
      <div className="play-card rounded-2xl sm:rounded-3xl p-4 sm:p-6 flex flex-col xl:flex-row justify-between gap-5">
        <div className="space-y-3 flex-1">
          <div className="play-skeleton-block h-5 w-36 rounded-full" />
          <div className="play-skeleton-block h-9 w-64 max-w-full rounded-xl" />
          <div className="play-skeleton-block h-3.5 w-80 max-w-full rounded-lg" />
          <div className="play-skeleton-block h-10 w-full sm:max-w-xl rounded-xl pt-1" />
        </div>
        <div className="play-skeleton-block h-36 w-full xl:w-[360px] rounded-2xl shrink-0" />
      </div>

      {/* Toolbar Skeleton */}
      <div className="play-card rounded-2xl sm:rounded-3xl p-2.5 sm:p-4 space-y-2 sm:space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <div className="play-skeleton-block h-9 w-48 sm:w-64 rounded-xl" />
          <div className="flex items-center gap-1.5">
            <div className="play-skeleton-block h-9 w-14 sm:w-24 rounded-xl" />
            <div className="play-skeleton-block h-9 w-9 rounded-xl" />
          </div>
        </div>
        <div className="play-skeleton-block h-9 w-full sm:hidden rounded-xl" />
        <div className="grid grid-cols-2 sm:flex gap-1.5 sm:gap-2">
          <div className="play-skeleton-block h-9 w-full sm:w-52 rounded-xl" />
          <div className="play-skeleton-block h-9 w-full sm:w-64 rounded-xl" />
        </div>
        <div className="play-skeleton-block h-8 w-full rounded-xl" />
      </div>

      {/* Stepped 3-Column Podium Skeleton */}
      <div className="play-card rounded-2xl sm:rounded-3xl p-3 sm:p-6">
        <div className="grid grid-cols-3 gap-1.5 sm:gap-4 items-end">
          <div className="flex flex-col items-center gap-2">
            <div className="play-skeleton-block w-14 h-14 sm:w-20 sm:h-20 rounded-2xl" />
            <div className="play-skeleton-block w-full h-24 sm:h-32 rounded-xl" />
          </div>
          <div className="flex flex-col items-center gap-2">
            <div className="play-skeleton-block w-16 h-16 sm:w-24 sm:h-24 rounded-2xl" />
            <div className="play-skeleton-block w-full h-32 sm:h-40 rounded-xl" />
          </div>
          <div className="flex flex-col items-center gap-2">
            <div className="play-skeleton-block w-14 h-14 sm:w-20 sm:h-20 rounded-2xl" />
            <div className="play-skeleton-block w-full h-20 sm:h-28 rounded-xl" />
          </div>
        </div>
      </div>

      {/* Rows Skeleton */}
      <div className="play-card rounded-3xl p-3 space-y-2">
        {[1, 2, 3, 4].map(i => (
          <div key={i} className="rounded-2xl p-3 flex items-center justify-between gap-4 bg-white/[0.02]">
            <div className="flex items-center gap-3">
              <div className="play-skeleton-block w-9 h-9 rounded-xl" />
              <div className="play-skeleton-block w-10 h-10 rounded-xl" />
              <div className="space-y-1.5">
                <div className="play-skeleton-block h-4 w-40 rounded-md" />
                <div className="play-skeleton-block h-3 w-28 rounded-md" />
              </div>
            </div>
            <div className="play-skeleton-block h-7 w-20 rounded-xl" />
          </div>
        ))}
      </div>
    </div>
  )
}
