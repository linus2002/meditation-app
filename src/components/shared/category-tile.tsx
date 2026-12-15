'use client';

import Image from 'next/image';

import type { Category } from '@/types';

/**
 * A category as a photo tile: its name and session count over a darkened
 * picture. Discover and Meditations both use it so the two look the same.
 */
export function CategoryTile({ category, onSelect }: { category: Category; onSelect: () => void }) {
  const Icon = category.icon;
  return (
    <button
      type="button"
      onClick={onSelect}
      className="group relative flex h-[88px] flex-col justify-end overflow-hidden rounded-tile p-3 text-left transition-transform duration-200 hover:-translate-y-0.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus/70"
    >
      <Image
        src={category.image}
        alt=""
        fill
        sizes="(max-width: 430px) 50vw, 200px"
        placeholder="blur"
        className="object-cover transition-transform duration-500 group-hover:scale-105"
      />
      <span
        aria-hidden="true"
        className="absolute inset-0 bg-[linear-gradient(180deg,rgba(10,12,36,0.25)_0%,rgba(10,12,36,0.55)_45%,rgba(10,12,36,0.88)_100%)]"
      />
      <Icon aria-hidden="true" className="absolute right-3 top-3 h-4 w-4 text-white/85" strokeWidth={1.8} />
      <span className="relative text-body-sm font-medium leading-tight text-white">{category.name}</span>
      <span className="relative mt-1 text-label leading-none text-white/85">
        {category.sessionCount} {category.sessionCount === 1 ? 'session' : 'sessions'}
      </span>
    </button>
  );
}
