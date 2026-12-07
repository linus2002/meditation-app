import { useId, type ReactNode } from 'react';
import Image from 'next/image';
import { AudioLines } from 'lucide-react';

import { photos, type PhotoKey } from '@/data/images';
import { getSoundCategory, getStudioSound, type SoundCategoryId } from '@/data/sound-library';
import { soundscapePhoto, type CardFigure } from '@/lib/sound-studio-art';
import type { StudioLayer } from '@/lib/sound-studio';
import { cn } from '@/lib/utils';

function gradient(category: SoundCategoryId): string {
  const [from, to] = getSoundCategory(category).tint;
  return `linear-gradient(135deg, ${from} 0%, ${to} 100%)`;
}

/** A sound's icon on its category's colour. */
export function SoundIcon({ soundId, className }: { soundId: string; className?: string }) {
  const sound = getStudioSound(soundId);
  const Icon = sound?.icon ?? AudioLines;
  return (
    <span
      aria-hidden="true"
      className={cn('flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-white', className)}
      style={{ background: gradient(sound?.category ?? 'ambient') }}
    >
      <Icon className="h-5 w-5" strokeWidth={1.7} />
    </span>
  );
}

/**
 * A soundscape's cover: the colour of its loudest sound's category, with the
 * icons of its first three sounds. Built from the layers, so it changes as the
 * mix does and needs no artwork.
 */
export function SoundscapeArt({
  layers,
  className,
  iconClassName = 'h-4 w-4',
  icons: count = 3,
}: {
  layers: readonly StudioLayer[];
  className?: string;
  iconClassName?: string;
  /** How many sound icons fit: fewer on small tiles. */
  icons?: number;
}) {
  const ordered = [...layers].sort((a, b) => b.volume - a.volume);
  const lead = ordered[0] ? getStudioSound(ordered[0].soundId) : undefined;
  const icons = ordered.slice(0, count).flatMap((layer) => {
    const sound = getStudioSound(layer.soundId);
    return sound ? [{ id: sound.id, Icon: sound.icon }] : [];
  });

  return (
    <span
      aria-hidden="true"
      className={cn('relative flex shrink-0 items-center justify-center overflow-hidden rounded-xl text-white', className)}
      style={{ background: gradient(lead?.category ?? 'ambient') }}
    >
      {icons.length === 0 ? (
        <AudioLines className={iconClassName} strokeWidth={1.7} />
      ) : (
        <span className="flex items-center gap-1.5">
          {icons.map(({ id, Icon }, index) => (
            <Icon
              key={id}
              className={cn(iconClassName, index > 0 && 'opacity-80')}
              strokeWidth={1.7}
            />
          ))}
        </span>
      )}
    </span>
  );
}

/**
 * A soundscape's cover as a photograph of where it takes you (see
 * lib/sound-studio-art), with its sounds' icons as a small badge so mixes
 * that share a place still read differently. Children are laid over it.
 */
export function SoundscapePhoto({
  layers,
  scene,
  photo,
  className,
  sizes = '200px',
  icons: count = 3,
  priority = false,
  children,
}: {
  layers: readonly StudioLayer[];
  scene?: PhotoKey | null;
  /** A photograph chosen by the list it's in (see `assignPhotos`), so neighbours differ. */
  photo?: PhotoKey;
  className?: string;
  /** The rendered width, for the image's srcset. */
  sizes?: string;
  /** How many sound icons the badge shows; 0 for none. */
  icons?: number;
  priority?: boolean;
  children?: ReactNode;
}) {
  const icons = [...layers]
    .sort((a, b) => b.volume - a.volume)
    .slice(0, count)
    .flatMap((layer) => {
      const sound = getStudioSound(layer.soundId);
      return sound ? [{ id: sound.id, Icon: sound.icon }] : [];
    });

  return (
    <span className={cn('relative block shrink-0 overflow-hidden bg-surface', className)}>
      <Image
        src={photos[photo ?? soundscapePhoto(layers, scene)]}
        alt=""
        fill
        sizes={sizes}
        placeholder="blur"
        priority={priority}
        className="object-cover"
      />
      {/* Keeps white text and icons readable on the brightest photos. */}
      <span aria-hidden="true" className="absolute inset-0 bg-gradient-to-t from-black/60 via-black/10 to-black/0" />
      {icons.length > 0 ? (
        <span
          aria-hidden="true"
          className="absolute bottom-2 left-2 flex items-center gap-1 rounded-full bg-black/35 px-2 py-1 text-white backdrop-blur-sm"
        >
          {icons.map(({ id, Icon }) => (
            <Icon key={id} className="h-3 w-3" strokeWidth={1.9} />
          ))}
        </span>
      ) : null}
      {children}
    </span>
  );
}

/** The white figure on an Explore card (see CARD_STYLES). Decorative. */
export function CardFigureArt({ figure, className }: { figure: CardFigure; className?: string }) {
  // Each card's clip needs its own id: several can be on screen at once.
  const clipId = `card-sphere-${useId().replace(/:/g, '')}`;
  if (figure === 'waves') {
    // Ovals shrinking and fading to the right, like a sound dying away.
    const ovals = Array.from({ length: 11 }, (_, i) => {
      const t = i / 10;
      return { x: 6 + i * 8.6 - t * t * 12, ry: 19 - t * 15, rx: 3.4 - t * 2.4, opacity: 1 - t * 0.55 };
    });
    return (
      <svg viewBox="0 0 100 40" aria-hidden="true" className={className}>
        {ovals.map((oval, i) => (
          <ellipse key={i} cx={oval.x} cy={20} rx={oval.rx} ry={oval.ry} fill="white" opacity={oval.opacity} />
        ))}
      </svg>
    );
  }
  if (figure === 'ring') {
    // A ring of dots in a few sizes, with gaps, like a struck bowl's ripple.
    const dots = Array.from({ length: 30 }, (_, i) => i)
      .filter((i) => ![6, 7, 19, 26].includes(i))
      .map((i) => {
        const angle = (i / 30) * Math.PI * 2 - Math.PI / 2;
        const size = 1.6 + 2.4 * Math.abs(Math.sin(i * 1.7)) ** 1.5;
        return { x: 50 + 40 * Math.cos(angle), y: 50 + 40 * Math.sin(angle), r: size };
      });
    return (
      <svg viewBox="0 0 100 100" aria-hidden="true" className={className}>
        {dots.map((dot, i) => (
          <circle key={i} cx={dot.x} cy={dot.y} r={dot.r} fill="white" />
        ))}
      </svg>
    );
  }
  // A circle cut into horizontal bands, like a sun over water.
  const bands = Array.from({ length: 11 }, (_, i) => ({ y: 5 + i * 8.3, height: 5.4 }));
  return (
    <svg viewBox="0 0 100 100" aria-hidden="true" className={className}>
      <defs>
        <clipPath id={clipId}>
          <circle cx="50" cy="50" r="45" />
        </clipPath>
      </defs>
      <g clipPath={`url(#${clipId})`}>
        {bands.map((band, i) => (
          <rect key={i} x="0" y={band.y} width="100" height={band.height} fill="white" />
        ))}
      </g>
    </svg>
  );
}
