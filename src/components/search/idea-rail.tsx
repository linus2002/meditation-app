import Image, { type StaticImageData } from 'next/image';
import Link from 'next/link';

export interface IdeaTile {
  key: string;
  href: string;
  image: StaticImageData;
  /** CSS object-position, for artwork whose subject is off-centre. */
  focus?: string;
  title: string;
}

interface IdeaRailProps {
  /** The small line above the heading, e.g. "Ideas for you". */
  eyebrow: string;
  title: string;
  tiles: IdeaTile[];
}

/**
 * One themed row on the search screen: a small line, a heading, then square
 * artwork tiles packed close together that scroll sideways. The row reads as
 * one strip, so only its two ends are rounded.
 */
export function IdeaRail({ eyebrow, title, tiles }: IdeaRailProps) {
  if (!tiles.length) return null;

  return (
    <section className="mt-9">
      <div className="px-5">
        <p className="text-body-sm text-ink-muted">{eyebrow}</p>
        <h2 className="mt-1 truncate text-[1.5rem] font-medium leading-tight text-ink">{title}</h2>
      </div>

      <div className="rail mt-3.5 flex snap-x scroll-px-5 gap-[3px] overflow-x-auto px-5">
        {tiles.map((tile) => (
          <Link
            key={tile.key}
            href={tile.href}
            className="group relative aspect-square w-[42vw] max-w-[170px] shrink-0 snap-start overflow-hidden rounded-[4px] first:rounded-l-[16px] last:rounded-r-[16px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-focus/70"
          >
            <Image
              src={tile.image}
              alt=""
              fill
              sizes="(max-width: 430px) 42vw, 170px"
              placeholder="blur"
              className="object-cover transition-transform duration-300 group-hover:scale-[1.03]"
              style={tile.focus ? { objectPosition: tile.focus } : undefined}
            />
            <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/70 to-transparent px-2.5 pb-2.5 pt-8">
              <p className="line-clamp-2 text-caption font-medium leading-snug text-white">{tile.title}</p>
            </div>
          </Link>
        ))}
      </div>
    </section>
  );
}
