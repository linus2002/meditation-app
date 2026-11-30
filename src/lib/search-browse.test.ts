import { afterEach, describe, expect, it } from 'vitest';

import { bundledContent, content, replaceContent, type Content } from '@/content';
import { buildBrowse, ROW_LENGTH } from '@/lib/search-browse';

/** A copy of the built-in content with a "Most people played" list, as Sanity would send it. */
const withMostPlayed = (picks: NonNullable<Content['home']['mostPlayed']>): Content => {
  const copy = JSON.parse(JSON.stringify(bundledContent)) as Content;
  copy.home.mostPlayed = picks;
  return copy;
};

const session = bundledContent.meditations.find((item) => item.inLibrary !== false)!;
const story = bundledContent.stories[bundledContent.stories.length - 1];
const program = bundledContent.programs[bundledContent.programs.length - 1];

afterEach(() => {
  replaceContent(bundledContent);
});

describe('the search slider', () => {
  it('holds two sessions, three stories and two programmes, in that order', () => {
    const { slides } = buildBrowse();
    expect(slides.map((slide) => slide.eyebrow)).toEqual([
      'Meditation',
      'Meditation',
      'Sleep story',
      'Sleep story',
      'Sleep story',
      'Program',
      'Program',
    ]);
  });

  it('opens each item on its own page', () => {
    for (const slide of buildBrowse().slides) {
      expect(slide.href).toMatch(/^\/(player|stories|programs)\/[a-z0-9-]+$/);
    }
  });

  it('sets a title only over programme photos, whose artwork carries none', () => {
    for (const slide of buildBrowse().slides) {
      expect(slide.showTitle).toBe(slide.eyebrow === 'Program');
    }
  });
});

describe('Most people played', () => {
  it('is empty, and so hidden, until the list is filled in the Studio', () => {
    expect(content.home.mostPlayed ?? []).toHaveLength(0);
    expect(buildBrowse().mostPlayed).toEqual([]);
  });

  it('follows the Studio list, in its order, across sessions, stories and programmes', () => {
    replaceContent(
      withMostPlayed([
        { kind: 'program', id: program.id },
        { kind: 'meditation', id: session.id },
        { kind: 'story', id: story.id },
      ]),
    );
    expect(buildBrowse().mostPlayed.map((item) => item.href)).toEqual([
      `/programs/${program.id}`,
      `/player/${session.id}`,
      `/stories/${story.id}`,
    ]);
  });

  it('leaves out anything this build has no page for', () => {
    replaceContent(
      withMostPlayed([
        { kind: 'meditation', id: 'added-after-this-build' },
        { kind: 'story', id: story.id },
      ]),
    );
    expect(buildBrowse().mostPlayed.map((item) => item.href)).toEqual([`/stories/${story.id}`]);
  });
});

describe('Recommendations', () => {
  it('fills a full row without repeating the slider or Most people played', () => {
    replaceContent(withMostPlayed([{ kind: 'story', id: story.id }]));
    const { slides, mostPlayed, recommendations } = buildBrowse();
    expect(recommendations).toHaveLength(ROW_LENGTH);
    const elsewhere = new Set([...slides, ...mostPlayed].map((item) => item.key));
    expect(recommendations.filter((item) => elsewhere.has(item.key))).toEqual([]);
  });

  it('mixes sessions, stories and programmes', () => {
    const kinds = new Set(buildBrowse().recommendations.map((item) => item.eyebrow));
    expect(kinds).toEqual(new Set(['Meditation', 'Sleep story', 'Program']));
  });
});
