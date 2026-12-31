'use client'

import React from 'react'

export function TeacherHubSkeleton() {
  return (
    <div
      className="play-ranking-skeleton space-y-5 sm:space-y-6"
      aria-busy="true"
      aria-hidden="true"
      inert
    >
      {/* Top Hub Command Strip Skeleton */}
      <div className="play-card rounded-2xl px-4 py-3 sm:px-5 sm:py-3.5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5">
          <div className="play-skeleton-block h-6 w-32 rounded-full" />
          <div className="play-skeleton-block h-4 w-64 max-w-full rounded-lg" />
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="play-skeleton-block h-9 w-36 rounded-xl" />
          <div className="play-skeleton-block h-9 w-28 rounded-xl" />
          <div className="play-skeleton-block h-9 w-32 rounded-xl" />
        </div>
      </div>

      {/* 3-Column Game Portals Skeleton */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        {[1, 2, 3].map(i => (
          <div key={i} className="play-card rounded-3xl p-5 flex flex-col justify-between gap-4">
            <div className="space-y-3.5">
              <div className="flex items-center justify-between gap-2">
                <div className="play-skeleton-block h-5 w-32 rounded-full" />
                <div className="play-skeleton-block h-5 w-24 rounded-full" />
              </div>
              <div className="flex items-center gap-3.5">
                <div className="play-skeleton-block w-14 h-14 rounded-2xl shrink-0" />
                <div className="space-y-2 flex-1 min-w-0">
                  <div className="play-skeleton-block h-5 w-36 rounded-lg" />
                  <div className="play-skeleton-block h-3.5 w-full rounded-md" />
                  <div className="play-skeleton-block h-3.5 w-4/5 rounded-md" />
                </div>
              </div>
            </div>
            <div className="flex items-center justify-between gap-2 pt-3 border-t border-white/10">
              <div className="play-skeleton-block h-7 w-24 rounded-xl" />
              <div className="play-skeleton-block h-7 w-16 rounded-xl" />
            </div>
          </div>
        ))}
      </div>

      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 px-1">
        <div className="space-y-2">
          <div className="play-skeleton-block h-5 w-44 rounded-full" />
          <div className="play-skeleton-block h-8 w-52 rounded-xl" />
          <div className="play-skeleton-block h-4 w-80 max-w-full rounded-lg" />
        </div>
        <div className="play-skeleton-block h-9 w-40 rounded-2xl" />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 sm:gap-5">
        <div className="lg:col-span-7 play-card rounded-2xl sm:rounded-3xl p-5 sm:p-6 space-y-4">
          <div className="flex items-center gap-3">
            <div className="play-skeleton-block w-12 h-12 rounded-2xl" />
            <div className="space-y-2 flex-1">
              <div className="play-skeleton-block h-5 w-44 rounded-lg" />
              <div className="play-skeleton-block h-4 w-72 max-w-full rounded-lg" />
            </div>
          </div>
          <div className="flex gap-2">
            <div className="play-skeleton-block h-6 w-36 rounded-xl" />
            <div className="play-skeleton-block h-6 w-36 rounded-xl" />
          </div>
          <div className="flex flex-col sm:flex-row gap-2.5">
            <div className="play-skeleton-block h-12 flex-1 rounded-2xl" />
            <div className="play-skeleton-block h-12 w-full sm:w-36 rounded-2xl" />
          </div>
        </div>

        <div className="lg:col-span-5 play-card rounded-2xl sm:rounded-3xl p-5 sm:p-6 space-y-4">
          <div className="flex items-center gap-3">
            <div className="play-skeleton-block w-12 h-12 rounded-2xl" />
            <div className="space-y-2 flex-1">
              <div className="play-skeleton-block h-5 w-36 rounded-lg" />
              <div className="play-skeleton-block h-4 w-60 max-w-full rounded-lg" />
            </div>
          </div>
          <div className="flex flex-col sm:flex-row gap-2.5 pt-4">
            <div className="play-skeleton-block h-12 flex-1 rounded-2xl" />
            <div className="play-skeleton-block h-12 w-full sm:w-28 rounded-2xl" />
          </div>
        </div>
      </div>

      <div className="play-card rounded-2xl sm:rounded-3xl p-5 sm:p-6 space-y-4">
        <div className="flex items-center justify-between">
          <div className="play-skeleton-block h-6 w-40 rounded-lg" />
          <div className="play-skeleton-block h-9 w-28 rounded-xl" />
        </div>
        <div className="play-skeleton-block h-28 rounded-2xl" />
      </div>
    </div>
  )
}

export function HubSkeleton() {
  return (
    <div
      className="play-ranking-skeleton space-y-7"
      aria-busy="true"
      aria-hidden="true"
      inert
    >
      {/* Hero Skeleton */}
      <div className="play-card play-hub-hero rounded-[2rem] p-4 sm:p-6 lg:p-7">
        <div className="play-hub-hero-grid">
          <div className="flex flex-col md:flex-row items-center gap-5 lg:gap-6 flex-1 min-w-0">
            <div className="flex flex-col items-center gap-2.5 shrink-0">
              <div className="play-skeleton-block play-hub-hero-avatar w-52 h-52 sm:w-60 sm:h-60 rounded-[2.75rem]" />
              <div className="play-skeleton-block h-7 w-28 rounded-full" />
            </div>
            <div className="play-hub-hero-center space-y-3 flex-1 w-full">
              <div className="flex flex-wrap gap-2">
                <div className="play-skeleton-block h-6 w-24 rounded-xl" />
                <div className="play-skeleton-block h-6 w-32 rounded-xl" />
                <div className="play-skeleton-block h-6 w-24 rounded-xl" />
              </div>
              <div className="play-skeleton-block h-9 w-72 max-w-full rounded-2xl" />
              <div className="space-y-2 max-w-xl">
                <div className="play-skeleton-block h-8 w-full rounded-xl" />
                <div className="play-skeleton-block h-14 w-full rounded-2xl" />
              </div>
            </div>
          </div>
          <div className="play-skeleton-block play-hub-hero-pin h-44 rounded-3xl" />
        </div>
      </div>

      {/* Mode Portals Skeleton */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-2.5 sm:gap-4">
        {[1, 2, 3, 4].map(i => (
          <div key={i} className="play-card rounded-2xl sm:rounded-3xl p-3.5 sm:p-6 flex sm:block items-center gap-3.5 sm:space-y-4 h-[84px] sm:h-52">
            <div className="flex justify-between shrink-0">
              <div className="play-skeleton-block w-11 h-11 sm:w-12 sm:h-12 rounded-xl sm:rounded-2xl" />
              <div className="play-skeleton-block hidden sm:block w-24 h-6 rounded-full" />
            </div>
            <div className="flex-1 space-y-2">
              <div className="play-skeleton-block h-5 w-40 rounded-lg" />
              <div className="play-skeleton-block h-7 sm:h-10 w-full rounded-xl" />
            </div>
          </div>
        ))}
      </div>

      {/* Bottom Panels Skeleton */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="play-card rounded-3xl p-6 space-y-3 h-80">
          <div className="play-skeleton-block h-6 w-44 rounded-lg" />
          {[1, 2, 3].map(i => (
            <div key={i} className="play-skeleton-block h-20 rounded-2xl" />
          ))}
        </div>
        <div className="play-card rounded-3xl p-6 space-y-3 h-80">
          <div className="play-skeleton-block h-6 w-52 rounded-lg" />
          {[1, 2].map(i => (
            <div key={i} className="play-skeleton-block h-24 rounded-2xl" />
          ))}
        </div>
      </div>
    </div>
  )
}
