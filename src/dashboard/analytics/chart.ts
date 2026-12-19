import type { AnalyticsKind } from '../../hits/filters.js';
import { bucketEnd, type AnalyticsBucket } from './queries.js';

export interface ChartRange {
  from: string;
  to: string;
}

export interface ChartMarkerInput {
  version: number;
  createdAt: string;
  targetUrl: string;
}

export interface ChartInput {
  kind: AnalyticsKind;
  unit: 'hour' | 'day';
  buckets: AnalyticsBucket[];
  markers: ChartMarkerInput[];
  selectedVersion: number | null;
  range: ChartRange;
}

export type SeriesKey = 'human' | 'bot' | 'duplicate';

export interface ChartSeries {
  key: SeriesKey;
  label: string;
  /** Tailwind utilities so the SVG follows the DESIGN.md tokens without inline styles (CSP). */
  fillClass: string;
  strokeClass: string;
  swatchClass: string;
}

export interface ChartMarker {
  version: number;
  /** Horizontal position as a percentage of the plot width. */
  x: number;
  label: string;
  targetUrl: string;
  createdAt: string;
  selected: boolean;
  anchor: 'start' | 'middle' | 'end';
  lane: 0 | 1;
}

export interface RenderedChart {
  svg: string;
  /** The chart's own heading copy; the card renders this so heading and SVG title cannot drift. */
  title: string;
  yMax: number;
  yTicks: number[];
  /** Widest y tick label in characters; the gutter must reserve at least this many `ch`. */
  yAxisChars: number;
  /** Series this view draws, in legend order; never empty. */
  series: [ChartSeries, ...ChartSeries[]];
  markers: ChartMarker[];
  bucketCount: number;
}

// The SVG has no viewBox: x is a percentage of the rendered width while y and
// every font size stay in pixels, so 14px labels stay 14px at 360px and 1280px.
const CHART_HEIGHT = 240;
const PLOT_TOP = 8;
const PLOT_BOTTOM = 210;
const PLOT_HEIGHT = PLOT_BOTTOM - PLOT_TOP;
const AXIS_LABEL_Y = 232;

const SERIES: Record<SeriesKey, ChartSeries> = {
  human: {
    key: 'human',
    label: 'Human clicks',
    fillClass: 'fill-chart-human',
    strokeClass: 'stroke-chart-human',
    swatchClass: 'bg-chart-human',
  },
  bot: {
    key: 'bot',
    label: 'Bot hits',
    fillClass: 'fill-chart-bot',
    strokeClass: 'stroke-chart-bot',
    swatchClass: 'bg-chart-bot',
  },
  duplicate: {
    key: 'duplicate',
    label: 'Duplicates',
    fillClass: 'fill-chart-duplicate',
    strokeClass: 'stroke-chart-duplicate',
    swatchClass: 'bg-chart-duplicate',
  },
};

// The non-empty tuple is the legend contract: every kind draws at least one
// series, so "no series visible" is not a state the chart can produce.
const DRAWN_SERIES: Record<AnalyticsKind, readonly [SeriesKey, ...SeriesKey[]]> = {
  human: ['human'],
  bot: ['bot'],
  all: ['human', 'bot', 'duplicate'],
};

const CHART_TITLES: Record<AnalyticsKind, string> = {
  human: 'Human clicks over time',
  bot: 'Bot hits over time',
  all: 'All hits over time',
};

export function escapeXml(value: string): string {
  return value.replace(
    /[&<>"']/g,
    (char) =>
      ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' })[char] ?? char,
  );
}

function pct(value: number): string {
  return `${value.toFixed(2)}%`;
}

function seriesFor(kind: AnalyticsKind): [ChartSeries, ...ChartSeries[]] {
  const [first, ...rest] = DRAWN_SERIES[kind];
  return [SERIES[first], ...rest.map((key) => SERIES[key])];
}

/** Smallest even-ish round number at or above the data, so half-ticks stay integers. */
export function niceMax(value: number): number {
  for (let exponent = 0; ; exponent += 1) {
    const magnitude = 10 ** exponent;
    for (const step of [2, 4, 6, 8, 10]) {
      const candidate = step * magnitude;
      if (candidate >= value && candidate >= 2) return candidate;
    }
  }
}

function bandsFor(
  bucket: AnalyticsBucket,
  kind: AnalyticsKind,
): { key: SeriesKey; from: number; to: number }[] {
  if (kind === 'human') return [{ key: 'human', from: 0, to: bucket.human }];
  if (kind === 'bot') return [{ key: 'bot', from: 0, to: bucket.bot }];
  return [
    { key: 'human', from: 0, to: bucket.human },
    { key: 'bot', from: bucket.human, to: bucket.human + bucket.bot },
    {
      key: 'duplicate',
      from: bucket.human + bucket.bot,
      to: bucket.human + bucket.bot + bucket.duplicate,
    },
  ];
}

function stackTotal(bucket: AnalyticsBucket, kind: AnalyticsKind): number {
  if (kind === 'human') return bucket.human;
  if (kind === 'bot') return bucket.bot;
  return bucket.human + bucket.bot + bucket.duplicate;
}

function axisLabel(start: string, unit: 'hour' | 'day'): string {
  // Hourly ticks carry day + hour only: the minute is always :00 and the full
  // timestamp is in each bucket title, while "MM-DD HH:MM" collides at 390px.
  return unit === 'hour' ? `${start.slice(5, 10)} ${start.slice(11, 13)}h` : start.slice(5, 10);
}

function bucketLabel(start: string): string {
  return `${start.slice(0, 10)} ${start.slice(11, 16)} UTC`;
}

function tickIndexes(count: number, maxTicks: number): number[] {
  if (count <= 1) return [0];
  if (count <= maxTicks) return [...Array(count).keys()];
  const indexes = new Set<number>([0, count - 1]);
  const slots = maxTicks - 2;
  for (let slot = 1; slot <= slots; slot += 1) {
    indexes.add(Math.round((slot * (count - 1)) / (slots + 1)));
  }
  return [...indexes].sort((a, b) => a - b);
}

/** 14px mono advance (0.6em), rounded up so a wider fallback still fits. */
const AXIS_CHAR_PX = 8.5;
/** Plot width left at the 360px floor; see DESIGN.md section 9. */
const AXIS_FLOOR_PLOT_PX = 240;
/** Minimum gap between neighbouring x labels. */
const AXIS_MIN_GAP_PX = 8;

interface AxisTick {
  index: number;
  x: number;
  anchor: 'start' | 'middle' | 'end';
  label: string;
}

/** True when no two labels are closer than AXIS_MIN_GAP_PX at the 360px floor. */
function ticksFit(ticks: AxisTick[], labelWidth: number): boolean {
  const boxes = ticks
    .map((tick) => {
      const center = (tick.x / 100) * AXIS_FLOOR_PLOT_PX;
      const left =
        tick.anchor === 'start'
          ? center
          : tick.anchor === 'end'
            ? center - labelWidth
            : center - labelWidth / 2;
      return { left, right: left + labelWidth };
    })
    .sort((a, b) => a.left - b.left);
  for (let i = 1; i < boxes.length; i += 1) {
    const previous = boxes[i - 1];
    const box = boxes[i];
    if (!previous || !box || box.left - previous.right < AXIS_MIN_GAP_PX) return false;
  }
  return true;
}

/** Edge ticks pin to the plot edges; interior ticks sit on bucket centers. */
function axisTicks(buckets: AnalyticsBucket[], unit: 'hour' | 'day'): AxisTick[] {
  if (buckets.length === 0) return [];
  const count = buckets.length;
  const labels = buckets.map((bucket) => axisLabel(bucket.start, unit));
  const widest = Math.max(...labels.map((label) => label.length)) * AXIS_CHAR_PX;
  const maxTicks = unit === 'hour' ? 3 : 4;
  for (let wanted = Math.min(maxTicks, count); wanted > 1; wanted -= 1) {
    const indexes = tickIndexes(count, wanted);
    const ticks = indexes.map((index, position): AxisTick => {
      const first = position === 0;
      const last = position === indexes.length - 1;
      return {
        index,
        x: first ? 0 : last ? 100 : ((index + 0.5) / count) * 100,
        anchor: first ? 'start' : last ? 'end' : 'middle',
        label: labels[index] ?? '',
      };
    });
    if (ticksFit(ticks, widest)) return ticks;
  }
  return [{ index: 0, x: 0, anchor: 'start', label: labels[0] ?? '' }];
}

function tooltip(bucket: AnalyticsBucket, kind: AnalyticsKind): string {
  const version = bucket.version === null ? '' : ` - v${bucket.version}`;
  const counts =
    kind === 'all'
      ? `${bucket.human} human, ${bucket.bot} bot, ${bucket.duplicate} duplicate`
      : kind === 'human'
        ? `${bucket.human} human`
        : `${bucket.bot} bot`;
  return `${bucketLabel(bucket.start)}${version} - ${counts}`;
}

/**
 * Hand-rolled step chart: stacked bands at low opacity with a 2px top edge,
 * one dashed vertical marker per target swap and a per-bucket hover title.
 * Geometry only - no SQL, no EJS, no inline styles.
 */
export function renderAnalyticsChart(input: ChartInput): RenderedChart {
  const count = input.buckets.length;
  const series = seriesFor(input.kind);
  const maxValue = Math.max(0, ...input.buckets.map((bucket) => stackTotal(bucket, input.kind)));
  const yMax = niceMax(maxValue);
  const yTicks = [yMax, yMax / 2, 0];
  const y = (value: number): number => PLOT_BOTTOM - (value / yMax) * PLOT_HEIGHT;
  const width = count > 0 ? 100 / count : 100;
  const parts: string[] = [];

  parts.push(
    `<line x1="0" x2="100%" y1="${PLOT_BOTTOM}" y2="${PLOT_BOTTOM}" class="stroke-border" stroke-dasharray="4 4" />`,
  );

  const previousTop = new Map<SeriesKey, number>();
  const previousHeight = new Map<SeriesKey, number>();
  input.buckets.forEach((bucket, index) => {
    const left = index * width;
    const right = (index + 1) * width;

    for (const band of bandsFor(bucket, input.kind)) {
      const top = y(band.to);
      const meta = SERIES[band.key];
      const height = band.to - band.from;
      const previous = previousTop.get(band.key);
      // A zero-height band rides on the band below it, so its join would redraw
      // that band's edge in its own color (orange duplicates where none exist).
      // Only close it when it actually had height to close.
      const ridesOnBelow = height === 0 && (previousHeight.get(band.key) ?? 0) === 0;
      if (previous !== undefined && !ridesOnBelow && Math.abs(previous - top) > 0.01) {
        parts.push(
          `<line data-series-join="${band.key}" x1="${pct(left)}" x2="${pct(left)}" y1="${previous.toFixed(2)}" y2="${top.toFixed(2)}" class="${meta.strokeClass}" stroke-width="2" />`,
        );
      }
      previousTop.set(band.key, top);
      previousHeight.set(band.key, height);
      if (band.to <= band.from) continue;
      const bottom = y(band.from);
      parts.push(
        `<rect data-band="${band.key}" x="${pct(left)}" y="${top.toFixed(2)}" width="${pct(width)}" height="${(bottom - top).toFixed(2)}" class="${meta.fillClass}" fill-opacity="0.18" />`,
      );
      parts.push(
        `<line data-series="${band.key}" x1="${pct(left)}" x2="${pct(right)}" y1="${top.toFixed(2)}" y2="${top.toFixed(2)}" class="${meta.strokeClass}" stroke-width="2" />`,
      );
    }

    parts.push(
      `<rect data-bucket-hit="${index}" x="${pct(left)}" y="${PLOT_TOP}" width="${pct(width)}" height="${PLOT_HEIGHT}" fill="transparent"><title>${escapeXml(tooltip(bucket, input.kind))}</title></rect>`,
    );
  });

  const first = input.buckets[0];
  const last = input.buckets[input.buckets.length - 1];
  // The plot's x axis is the bucket grid, not the filter range: a marker must
  // land in the bucket that contains it even when `from` is mid-bucket.
  const fromMs = first ? Date.parse(first.start) : Date.parse(input.range.from);
  const toMs = last ? Date.parse(bucketEnd(last.start, input.unit)) : Date.parse(input.range.to);
  const span = Math.max(1, toMs - fromMs);
  const markers: ChartMarker[] = [];
  let previousX: number | null = null;
  let previousLane: 0 | 1 = 0;
  for (const marker of input.markers) {
    const raw = ((Date.parse(marker.createdAt) - fromMs) / span) * 100;
    const x = Math.min(100, Math.max(0, raw));
    const anchor: ChartMarker['anchor'] = x < 12 ? 'start' : x > 88 ? 'end' : 'middle';
    const lane: 0 | 1 =
      previousX !== null && Math.abs(previousX - x) < 8 ? (previousLane === 0 ? 1 : 0) : 0;
    previousX = x;
    previousLane = lane;
    const selected = marker.version === input.selectedVersion;
    markers.push({
      version: marker.version,
      x,
      label: `v${marker.version}`,
      targetUrl: marker.targetUrl,
      createdAt: marker.createdAt,
      selected,
      anchor,
      lane,
    });
  }

  for (const marker of markers) {
    const lineClass = marker.selected ? 'stroke-accent' : 'stroke-border-strong';
    const textClass = marker.selected ? 'fill-ink' : 'fill-muted';
    const textY = marker.lane === 0 ? 20 : 36;
    parts.push(
      `<g data-marker="v${marker.version}" data-marker-x="${marker.x.toFixed(2)}"${marker.selected ? ' data-marker-selected="true"' : ''}>`,
      `<title>${escapeXml(`v${marker.version} - ${marker.targetUrl}`)}</title>`,
      `<line x1="${pct(marker.x)}" x2="${pct(marker.x)}" y1="${PLOT_TOP}" y2="${PLOT_BOTTOM}" class="${lineClass}" stroke-width="${marker.selected ? 2 : 1}" stroke-dasharray="4 4" />`,
      `<text x="${pct(marker.x)}" y="${textY}" text-anchor="${marker.anchor}" class="${textClass} font-mono stroke-surface" font-size="14" stroke-width="3" paint-order="stroke">${escapeXml(marker.label)}</text>`,
      '</g>',
    );
  }

  for (const tick of axisTicks(input.buckets, input.unit)) {
    parts.push(
      `<text data-axis-tick="${tick.index}" x="${pct(tick.x)}" y="${AXIS_LABEL_Y}" text-anchor="${tick.anchor}" class="fill-muted font-mono" font-size="14">${escapeXml(tick.label)}</text>`,
    );
  }

  const title = CHART_TITLES[input.kind];
  const description = `${input.unit === 'hour' ? 'Hourly' : 'Daily'} step chart from ${input.range.from} to ${input.range.to}, ${count} buckets, times in UTC.`;
  const svg = [
    `<svg width="100%" height="${CHART_HEIGHT}" role="img" aria-labelledby="analytics-chart-title analytics-chart-desc" data-chart-kind="${input.kind}">`,
    `<title id="analytics-chart-title">${escapeXml(title)}</title>`,
    `<desc id="analytics-chart-desc">${escapeXml(description)}</desc>`,
    ...parts,
    '</svg>',
  ].join('');

  return {
    svg,
    title,
    yMax,
    yTicks,
    yAxisChars: Math.max(...yTicks.map((tick) => String(tick).length)),
    series,
    markers,
    bucketCount: count,
  };
}
