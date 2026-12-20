import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import type { AnalyticsBucket, AnalyticsKind } from '../../api/types';
import { AnalyticsChart } from './analytics-chart';
import { buildChart, niceMax, type ChartInput } from './chart';

const KINDS: AnalyticsKind[] = ['human', 'bot', 'all'];
const RANGE = { from: '2026-01-01T00:00:00.000Z', to: '2026-01-01T12:00:00.000Z' };
const MARKERS = [
  { version: 1, createdAt: '2026-01-01T00:00:00.000Z', targetUrl: 'https://example.com/a' },
  { version: 2, createdAt: '2026-01-01T06:00:00.000Z', targetUrl: 'https://example.com/b' },
];

function bucket(overrides: Partial<AnalyticsBucket> = {}): AnalyticsBucket {
  return {
    start: '2026-01-01T00:00:00.000Z',
    human: 0,
    bot: 0,
    duplicate: 0,
    version: 1,
    ...overrides,
  };
}

/** One bucket per hour from RANGE.from, as the server gap-fills a 12-hour range. */
function hourlyBuckets(count: number): AnalyticsBucket[] {
  return [...Array(count).keys()].map((hour) =>
    bucket({ start: new Date(Date.parse(RANGE.from) + hour * 3_600_000).toISOString() }),
  );
}

/** One bucket per day from RANGE.from, for the daily axis labels. */
function dailyBuckets(count: number): AnalyticsBucket[] {
  return [...Array(count).keys()].map((day) =>
    bucket({ start: new Date(Date.parse(RANGE.from) + day * 86_400_000).toISOString() }),
  );
}

function input(overrides: Partial<ChartInput> = {}): ChartInput {
  return {
    kind: 'human',
    unit: 'hour',
    buckets: hourlyBuckets(12),
    markers: MARKERS,
    selectedVersion: null,
    range: RANGE,
    ...overrides,
  };
}

/** The real component, rendered to its SVG string - the same artifact the browser gets. */
function render(overrides: Partial<ChartInput> = {}) {
  const model = buildChart(input(overrides));
  const svg = renderToStaticMarkup(
    createElement(AnalyticsChart, { model, kind: input(overrides).kind }),
  );
  return { ...model, svg };
}

function count(haystack: string, needle: string): number {
  return haystack.split(needle).length - 1;
}

interface BandRect {
  y: number;
  height: number;
}

/** The filled band rectangle per series, so stacking can be asserted geometrically. */
function bandRects(svg: string): Record<string, BandRect> {
  const rects: Record<string, BandRect> = {};
  for (const match of svg.matchAll(
    /<rect data-band="([a-z]+)" x="[^"]*" y="([\d.]+)" width="[^"]*" height="([\d.]+)"/g,
  )) {
    const [, key, y, height] = match;
    if (!key || y === undefined || height === undefined) continue;
    rects[key] = { y: Number(y), height: Number(height) };
  }
  return rects;
}

interface ParsedTick {
  index: number;
  x: number;
  anchor: string;
  label: string;
}

/** The x-axis labels, parsed so density can be asserted without whole-string matches. */
function parsedTicks(svg: string): ParsedTick[] {
  return [...svg.matchAll(
    /<text data-axis-tick="(\d+)" x="([\d.]+)%" y="[\d.]+" text-anchor="(start|middle|end)"[^>]*>([^<]*)<\/text>/g,
  )].map(([, index, x, anchor, label]) => ({
    index: Number(index),
    x: Number(x),
    anchor: anchor ?? 'middle',
    label: label ?? '',
  }));
}

// The 360px floor budget the chart plans against: 14px mono advance and the
// plot width left after the shell, card, flex gap and five-digit y gutter.
const AXIS_CHAR_PX = 8.5;
const FLOOR_PLOT_PX = 240;

/** Smallest pixel gap between neighbouring axis labels at the 360px floor. */
function minGapPx(svg: string): number {
  const boxes = parsedTicks(svg)
    .map((tick) => {
      const center = (tick.x / 100) * FLOOR_PLOT_PX;
      const width = tick.label.length * AXIS_CHAR_PX;
      const left =
        tick.anchor === 'start'
          ? center
          : tick.anchor === 'end'
            ? center - width
            : center - width / 2;
      return { left, right: left + width };
    })
    .sort((a, b) => a.left - b.left);
  let min = Number.POSITIVE_INFINITY;
  for (let i = 1; i < boxes.length; i += 1) {
    const previous = boxes[i - 1];
    const box = boxes[i];
    if (previous && box) min = Math.min(min, box.left - previous.right);
  }
  return min;
}

describe('AnalyticsChart x axis', () => {
  it.each([1, 2, 3, 4, 5, 6, 12, 24, 42, 48])(
    'keeps hourly labels at least 8px apart for %i buckets at 360px',
    (count) => {
      expect(minGapPx(render({ buckets: hourlyBuckets(count) }).svg)).toBeGreaterThanOrEqual(8);
    },
  );

  it.each([1, 3, 5, 6, 12, 90, 366])(
    'keeps daily labels at least 8px apart for %i buckets at 360px',
    (count) => {
      expect(minGapPx(render({ unit: 'day', buckets: dailyBuckets(count) }).svg)).toBeGreaterThanOrEqual(8);
    },
  );

  it('pins the edges and drops the middle hourly label at the floor', () => {
    const ticks = parsedTicks(render({ buckets: hourlyBuckets(12) }).svg);
    expect(ticks).toHaveLength(2);
    expect(ticks[0]).toMatchObject({ index: 0, x: 0, anchor: 'start' });
    expect(ticks[1]).toMatchObject({ index: 11, x: 100, anchor: 'end' });
  });

  it('keeps four daily ticks with the edges pinned', () => {
    const ticks = parsedTicks(render({ unit: 'day', buckets: dailyBuckets(12) }).svg);
    expect(ticks).toHaveLength(4);
    expect(ticks[0]).toMatchObject({ x: 0, anchor: 'start' });
    expect(ticks[ticks.length - 1]).toMatchObject({ x: 100, anchor: 'end' });
  });

  it('separates two ticks on a two-bucket hourly chart', () => {
    const svg = render({ buckets: hourlyBuckets(2) }).svg;
    expect(parsedTicks(svg)).toHaveLength(2);
    expect(minGapPx(svg)).toBeGreaterThanOrEqual(8);
  });
});

describe('AnalyticsChart responsive contract', () => {
  it('is full width with a fixed pixel height and no viewBox', () => {
    const { svg } = render();
    expect(svg).toContain('width="100%"');
    expect(svg).toContain('height="240"');
    expect(svg).not.toContain('viewBox');
  });

  it('describes itself as an image with a text alternative', () => {
    const { svg } = render();
    expect(svg).toContain('role="img"');
    expect(svg).toContain('<desc id="analytics-chart-desc">');
  });
});

describe('AnalyticsChart title', () => {
  const expectedTitles: Record<AnalyticsKind, string> = {
    human: 'Human clicks over time',
    bot: 'Bot hits over time',
    all: 'All hits over time',
  };

  it.each(KINDS)('exposes one title to the card and the SVG for kind=%s', (kind) => {
    const chart = render({ kind });
    expect(chart.title).toBe(expectedTitles[kind]);
    expect(chart.svg).toContain(`<title id="analytics-chart-title">${chart.title}</title>`);
  });
});

describe('AnalyticsChart swap markers', () => {
  it('places a vertical marker at each target timestamp, labeled v1 and v2', () => {
    const chart = render();
    expect(chart.markers.map((marker) => marker.label)).toEqual(['v1', 'v2']);
    expect(chart.markers[0]?.x).toBe(0);
    expect(chart.markers[1]?.x).toBe(50);
    expect(chart.svg).toContain('data-marker="v1"');
    expect(chart.svg).toContain('data-marker-x="50.00"');
    expect(chart.svg).toContain('>v2</text>');
  });

  it('anchors labels inward at the edges', () => {
    const chart = render();
    expect(chart.markers[0]?.anchor).toBe('start');
    expect(chart.markers[1]?.anchor).toBe('middle');
  });

  it('places a marker inside the bucket that contains it, not at its filter-range share', () => {
    const chart = render({
      range: { from: '2026-01-01T03:42:00.000Z', to: '2026-01-01T04:42:00.000Z' },
      buckets: [
        bucket({ start: '2026-01-01T03:00:00.000Z' }),
        bucket({ start: '2026-01-01T04:00:00.000Z' }),
      ],
      markers: [
        { version: 1, createdAt: '2026-01-01T04:37:00.000Z', targetUrl: 'https://example.com/a' },
      ],
    });
    // 04:37 is 97 of the 120 plotted minutes (03:00-05:00), not 55 of the 60 filter minutes.
    expect(chart.markers[0]?.x).toBeCloseTo(80.83, 2);
    expect(chart.svg).toContain('data-marker-x="80.83"');
  });

  it('staggers two markers that would collide', () => {
    const chart = render({
      markers: [
        { version: 1, createdAt: '2026-01-01T00:00:00.000Z', targetUrl: 'https://example.com/a' },
        { version: 2, createdAt: '2026-01-01T00:10:00.000Z', targetUrl: 'https://example.com/b' },
      ],
    });
    expect(chart.markers.map((marker) => marker.lane)).toEqual([0, 1]);
  });

  it('emphasizes the selected version', () => {
    const chart = render({ selectedVersion: 2 });
    expect(chart.markers[0]?.selected).toBe(false);
    expect(chart.markers[1]?.selected).toBe(true);
    expect(chart.svg).toContain('data-marker-selected="true"');
  });
});

describe('AnalyticsChart series', () => {
  const expectedKeys: Record<AnalyticsKind, string[]> = {
    human: ['human'],
    bot: ['bot'],
    all: ['human', 'bot', 'duplicate'],
  };

  it.each(KINDS)('lists exactly the drawn series for kind=%s', (kind) => {
    const chart = render({ kind });
    expect(chart.series.length).toBeGreaterThanOrEqual(1);
    expect(chart.series.map((series) => series.key)).toEqual(expectedKeys[kind]);
  });

  it('draws only humans by default', () => {
    const chart = render({ buckets: [bucket({ human: 4, bot: 2, duplicate: 1 })] });
    expect(chart.series.map((series) => series.key)).toEqual(['human']);
    expect(chart.svg).toContain('stroke-chart-human');
    expect(chart.svg).not.toContain('stroke-chart-bot');
    expect(chart.svg).not.toContain('stroke-chart-duplicate');
  });

  it('draws only bots for the bot view', () => {
    const chart = render({ kind: 'bot', buckets: [bucket({ human: 4, bot: 2, duplicate: 1 })] });
    expect(chart.svg).toContain('stroke-chart-bot');
    expect(chart.svg).not.toContain('stroke-chart-human');
  });

  it('stacks all three series for the all view', () => {
    const chart = render({ kind: 'all', buckets: [bucket({ human: 4, bot: 2, duplicate: 1 })] });
    expect(chart.series).toHaveLength(3);
    for (const key of ['human', 'bot', 'duplicate']) {
      expect(chart.svg).toContain(`stroke-chart-${key}`);
      expect(chart.svg).toContain(`data-band="${key}"`);
    }

    // yMax is 8 over a 202px plot: each band must start where the previous ends,
    // so a regression that draws the bot band from 0 instead of bucket.human fails.
    const bands = bandRects(chart.svg);
    expect(bands.human).toEqual({ y: 109, height: 101 });
    expect(bands.bot).toEqual({ y: 58.5, height: 50.5 });
    expect(bands.duplicate).toEqual({ y: 33.25, height: 25.25 });
    expect((bands.bot?.y ?? 0) + (bands.bot?.height ?? 0)).toBeCloseTo(bands.human?.y ?? -1, 5);
    expect((bands.duplicate?.y ?? 0) + (bands.duplicate?.height ?? 0)).toBeCloseTo(
      bands.bot?.y ?? -1,
      5,
    );
  });

  it('keeps a zero bucket in the plot instead of dropping it', () => {
    const chart = render({
      buckets: [
        bucket({ human: 3 }),
        bucket({ start: '2026-01-01T01:00:00.000Z' }),
        bucket({ start: '2026-01-01T02:00:00.000Z', human: 1 }),
      ],
    });
    expect(chart.bucketCount).toBe(3);
    expect(count(chart.svg, 'data-bucket-hit=')).toBe(3);
    expect(chart.svg).toContain('0 human');
  });

  it('connects the step line across a zero bucket', () => {
    const chart = render({
      buckets: [
        bucket({ human: 4 }),
        bucket({ start: '2026-01-01T01:00:00.000Z' }),
        bucket({ start: '2026-01-01T02:00:00.000Z', human: 2 }),
      ],
    });
    // yMax is 4 over a 202px plot: 4 -> 8px, 0 -> 210px, 2 -> 109px.
    expect(chart.svg).toContain('data-series-join="human" x1="33.33%" x2="33.33%" y1="8" y2="210"');
    expect(chart.svg).toContain('data-series-join="human" x1="66.67%" x2="66.67%" y1="210" y2="109"');
  });

  it('represents a zero bucket by the baseline and joins, not a zero-height segment', () => {
    const chart = render({
      buckets: [
        bucket({ human: 4 }),
        bucket({ start: '2026-01-01T01:00:00.000Z' }),
        bucket({ start: '2026-01-01T02:00:00.000Z', human: 2 }),
      ],
    });
    // The baseline is the only horizontal stroke at zero, and it is dashed.
    expect(chart.svg).toMatch(/<line x1="0" x2="100%" y1="210" y2="210" class="[^"]*" stroke-dasharray="4 4"><\/line>/);
    // The quiet hour draws no top edge and no band; only buckets 0 and 2 do.
    expect(count(chart.svg, 'data-series="human"')).toBe(2);
    expect(count(chart.svg, 'data-band="human"')).toBe(2);
    expect(chart.svg).not.toContain('height="0"');
    // It is held by its two joins: down into zero, then back up.
    expect(count(chart.svg, 'data-series-join="human"')).toBe(2);
  });

  it('does not overdraw the stacked joins with a zero-height series', () => {
    const chart = render({
      kind: 'all',
      buckets: [bucket({ human: 4 }), bucket({ start: '2026-01-01T01:00:00.000Z', human: 2 })],
    });
    // yMax is 4: human 4 -> 8px and 2 -> 109px. Bot and duplicate stay zero-height
    // on the human top, so their tops move with it but they have no edge to join.
    expect(count(chart.svg, 'data-series-join=')).toBe(1);
    expect(chart.svg).toContain('data-series-join="human" x1="50.00%" x2="50.00%" y1="8" y2="109"');
    expect(chart.svg).not.toContain('data-series-join="bot"');
    expect(chart.svg).not.toContain('data-series-join="duplicate"');
  });

  it('joins a stacked series whose band changed height', () => {
    const chart = render({
      kind: 'all',
      buckets: [
        bucket({ human: 4 }),
        bucket({ start: '2026-01-01T01:00:00.000Z', human: 2, bot: 1 }),
      ],
    });
    // yMax is 4: the bot top moves 8px -> 58.5px, while duplicate stays zero-height.
    expect(chart.svg).toContain('data-series-join="bot" x1="50.00%" x2="50.00%" y1="8" y2="58.5"');
    expect(chart.svg).not.toContain('data-series-join="duplicate"');
  });

  it('scales the band against a nice maximum', () => {
    const chart = render({ buckets: [bucket({ human: 3 })] });
    expect(chart.yMax).toBe(4);
    expect(chart.yTicks).toEqual([4, 2, 0]);
    // 3 of 4 over a 202px plot -> 151.5px tall band.
    expect(chart.svg).toContain('height="151.5"');
  });

  it('reports the widest tick in characters for the gutter', () => {
    const wide = render({ buckets: [bucket({ human: 12000 })] });
    expect(wide.yMax).toBe(20000);
    expect(wide.yTicks).toEqual([20000, 10000, 0]);
    expect(wide.yAxisChars).toBe(5);

    expect(render({ buckets: [bucket({ human: 3 })] }).yAxisChars).toBe(1);
  });

  it('names only the visible series in the bucket tooltip', () => {
    const buckets = [bucket({ human: 4, bot: 2, duplicate: 1 })];
    expect(render({ buckets }).svg).toContain('4 human</title>');
    expect(render({ buckets }).svg).not.toContain('2 bot');
    expect(render({ kind: 'all', buckets }).svg).toContain('4 human, 2 bot, 1 duplicate');
  });

  it('labels hourly ticks by day and hour and drops the middle at the 360px floor', () => {
    const chart = render({
      buckets: [
        bucket({ start: '2026-01-01T00:00:00.000Z' }),
        bucket({ start: '2026-01-01T01:00:00.000Z' }),
        bucket({ start: '2026-01-01T02:00:00.000Z' }),
      ],
    });
    expect(parsedTicks(chart.svg).map((tick) => tick.label)).toEqual(['01-01 00h', '01-01 02h']);
    expect(chart.svg).not.toContain('01-01 00:00</text>');
  });
});

describe('AnalyticsChart escaping', () => {
  it('escapes marker target URLs inside the SVG title', () => {
    const chart = render({
      markers: [
        { version: 1, createdAt: RANGE.from, targetUrl: 'https://example.com/<script>alert("x")</script>' },
      ],
    });
    expect(chart.svg).toContain('&lt;script&gt;');
    expect(chart.svg).not.toContain('<script>');
  });
});

describe('niceMax', () => {
  it.each([
    [0, 2],
    [1, 2],
    [2, 2],
    [3, 4],
    [5, 6],
    [10, 10],
    [11, 20],
    [100, 100],
    [101, 200],
  ])('turns %i into %i', (value, expected) => {
    expect(niceMax(value)).toBe(expected);
  });

  it('keeps every tick an integer', () => {
    for (const value of [0, 1, 3, 5, 7, 9, 13, 42]) {
      const chart = render({ buckets: [bucket({ human: value })] });
      for (const tick of chart.yTicks) expect(Number.isInteger(tick)).toBe(true);
    }
  });
});
