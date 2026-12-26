'use client'

import React from 'react'

export function ArenaSkeleton() {
  return (
    <div
      className="play-ranking-skeleton space-y-6"
      aria-busy="true"
      aria-hidden="true"
      inert
    >
      {/* Hero Banner Skeleton */}
      <div className="play-card rounded-[2rem] p-6 sm:p-8 flex flex-col xl:flex-row justify-between gap-6">
        <div className="space-y-4 flex-1">
          <div className="flex items-center gap-2.5">
            <div className="play-skeleton-block h-6 w-28 rounded-full" />
            <div className="play-skeleton-block h-6 w-36 rounded-full" />
          </div>
          <div className="play-skeleton-block h-10 w-72 max-w-full rounded-2xl" />
          <div className="play-skeleton-block h-4 w-96 max-w-full rounded-lg" />
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 pt-1">
            {[1, 2, 3, 4].map(i => (
              <div key={i} className="play-skeleton-block h-16 rounded-2xl" />
            ))}
          </div>
        </div>
        <div className="play-skeleton-block h-44 w-full xl:w-[340px] rounded-3xl shrink-0" />
      </div>

      {/* PIN Portal Skeleton */}
      <div className="play-card rounded-3xl p-6 flex flex-col lg:flex-row items-center justify-between gap-4">
        <div className="flex items-center gap-4 w-full lg:w-auto">
          <div className="play-skeleton-block w-14 h-14 rounded-2xl shrink-0" />
          <div className="space-y-2 flex-1">
            <div className="play-skeleton-block h-5 w-64 max-w-full rounded-lg" />
            <div className="play-skeleton-block h-3.5 w-80 max-w-full rounded-lg" />
          </div>
        </div>
        <div className="play-skeleton-block h-14 w-full lg:w-80 rounded-2xl shrink-0" />
      </div>

      {/* Filter Bar Skeleton */}
      <div className="play-card rounded-3xl p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex gap-2">
          {[1, 2, 3, 4].map(i => (
            <div key={i} className="play-skeleton-block h-9 w-24 rounded-xl" />
          ))}
        </div>
        <div className="play-skeleton-block h-9 w-64 rounded-2xl" />
      </div>

      {/* Room Cards Skeleton */}
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
        {[1, 2, 3].map(i => (
          <div key={i} className="play-card rounded-3xl p-5 space-y-4">
            <div className="flex items-center justify-between">
              <div className="play-skeleton-block h-6 w-28 rounded-lg" />
              <div className="play-skeleton-block h-6 w-24 rounded-lg" />
            </div>
            <div className="flex items-center gap-3">
              <div className="play-skeleton-block w-12 h-12 rounded-2xl shrink-0" />
              <div className="space-y-1.5 flex-1">
                <div className="play-skeleton-block h-5 w-40 rounded-lg" />
                <div className="play-skeleton-block h-3.5 w-32 rounded-lg" />
              </div>
            </div>
            <div className="play-skeleton-block h-16 rounded-2xl" />
            <div className="flex items-center justify-between pt-2">
              <div className="play-skeleton-block h-5 w-20 rounded-lg" />
              <div className="play-skeleton-block h-9 w-28 rounded-xl" />
            </div>
          </div>
        ))}
      </div>
    </div>
  )
}
