import { describe, expect, it } from 'vitest';
import {
  escapeXml,
  niceMax,
  renderAnalyticsChart,
  type ChartInput,
} from '../../src/dashboard/analytics/chart.js';
import type { AnalyticsBucket } from '../../src/dashboard/analytics/queries.js';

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

function render(overrides: Partial<ChartInput> = {}) {
  return renderAnalyticsChart({
    kind: 'human',
    unit: 'hour',
    buckets: [bucket()],
    markers: MARKERS,
    selectedVersion: null,
    range: RANGE,
    ...overrides,
  });
}

function count(haystack: string, needle: string): number {
  return haystack.split(needle).length - 1;
}

describe('renderAnalyticsChart responsive contract', () => {
  it('is full width with a fixed pixel height and no viewBox', () => {
    const { svg } = render();
    expect(svg).toContain('width="100%"');
    expect(svg).toContain('height="240"');
    expect(svg).not.toContain('viewBox');
  });

  it('describes itself as an image with a title and a text alternative', () => {
    const { svg } = render();
    expect(svg).toContain('role="img"');
    expect(svg).toContain('<title id="analytics-chart-title">Human clicks over time</title>');
    expect(svg).toContain('<desc id="analytics-chart-desc">');
  });
});

describe('renderAnalyticsChart swap markers', () => {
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

describe('renderAnalyticsChart series', () => {
  it('draws only humans by default', () => {
    const chart = render({ buckets: [bucket({ human: 4, bot: 2, duplicate: 1 })] });
    expect(chart.series.filter((series) => series.visible).map((series) => series.key)).toEqual([
      'human',
    ]);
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
    expect(chart.series.filter((series) => series.visible)).toHaveLength(3);
    for (const key of ['human', 'bot', 'duplicate']) {
      expect(chart.svg).toContain(`stroke-chart-${key}`);
      expect(chart.svg).toContain(`data-band="${key}"`);
    }
  });

  it('keeps a zero bucket in the plot instead of dropping it', () => {
    const chart = render({
      buckets: [bucket({ human: 3 }), bucket({ start: '2026-01-01T01:00:00.000Z' }), bucket({ start: '2026-01-01T02:00:00.000Z', human: 1 })],
    });
    expect(chart.bucketCount).toBe(3);
    expect(count(chart.svg, 'data-bucket-hit=')).toBe(3);
    expect(chart.svg).toContain('0 human');
  });

  it('scales the band against a nice maximum', () => {
    const chart = render({ buckets: [bucket({ human: 3 })] });
    expect(chart.yMax).toBe(4);
    expect(chart.yTicks).toEqual([4, 2, 0]);
    // 3 of 4 over a 202px plot -> 151.5px tall band.
    expect(chart.svg).toContain('height="151.50"');
  });

  it('names only the visible series in the bucket tooltip', () => {
    const buckets = [bucket({ human: 4, bot: 2, duplicate: 1 })];
    expect(render({ buckets }).svg).toContain('4 human</title>');
    expect(render({ buckets }).svg).not.toContain('2 bot');
    expect(render({ kind: 'all', buckets }).svg).toContain('4 human, 2 bot, 1 duplicate');
  });
});

describe('renderAnalyticsChart escaping', () => {
  it('escapes marker target URLs inside the SVG title', () => {
    const chart = render({
      markers: [
        { version: 1, createdAt: RANGE.from, targetUrl: 'https://example.com/<script>alert("x")</script>' },
      ],
    });
    expect(chart.svg).toContain('&lt;script&gt;');
    expect(chart.svg).not.toContain('<script>');
  });

  it('escapes every XML special character', () => {
    expect(escapeXml(`<&>"'`)).toBe('&lt;&amp;&gt;&quot;&apos;');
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
