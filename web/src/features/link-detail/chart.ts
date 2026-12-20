import type { AnalyticsBucket, AnalyticsKind } from '../../api/types';

/**
 * Chart geometry, ported from the server's hand-rolled SVG chart: a step chart
 * with stacked bands at low opacity, a 2px top edge per band, one dashed
 * vertical marker per target swap and a per-bucket hover title. Pure data in,
 * pure geometry out - the React component only draws the result.
 *
 * The SVG has no viewBox: x is a percentage of the rendered width while y and
 * every font size stay in pixels, so 14px labels stay 14px at 360px and 1280px.
 */

export const CHART_HEIGHT = 240;
export const PLOT_TOP = 8;
export const PLOT_BOTTOM = 210;
export const PLOT_HEIGHT = PLOT_BOTTOM - PLOT_TOP;
export const AXIS_LABEL_Y = 232;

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

export interface BandGeometry {
  key: SeriesKey;
  x: string;
  x2: string;
  width: string;
  top: number;
  height: number;
}

export interface JoinGeometry {
  key: SeriesKey;
  x: string;
  from: number;
  to: number;
}

export interface BucketGeometry {
  index: number;
  x: string;
  width: string;
  bands: BandGeometry[];
  joins: JoinGeometry[];
  tooltip: string;
}

export interface AxisTick {
  index: number;
  x: string;
  anchor: 'start' | 'middle' | 'end';
  label: string;
}

export interface ChartModel {
  title: string;
  description: string;
  yMax: number;
  yTicks: number[];
  yAxisChars: number;
  series: [ChartSeries, ...ChartSeries[]];
  markers: ChartMarker[];
  buckets: BucketGeometry[];
  axisTicks: AxisTick[];
  bucketCount: number;
}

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

export function pct(value: number): string {
  return `${value.toFixed(2)}%`;
}

/** Geometry is rounded once here so rendered attributes stay stable and readable. */
export function round2(value: number): number {
  return Math.round(value * 100) / 100;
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

export function bandsFor(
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

export function stackTotal(bucket: AnalyticsBucket, kind: AnalyticsKind): number {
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

export function tickIndexes(count: number, maxTicks: number): number[] {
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

/** True when no two labels are closer than AXIS_MIN_GAP_PX at the 360px floor. */
export function ticksFit(ticks: AxisTick[], labelWidth: number): boolean {
  const boxes = ticks
    .map((tick) => {
      const center = (Number.parseFloat(tick.x) / 100) * AXIS_FLOOR_PLOT_PX;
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
export function axisTicks(buckets: AnalyticsBucket[], unit: 'hour' | 'day'): AxisTick[] {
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
        x: pct(first ? 0 : last ? 100 : ((index + 0.5) / count) * 100),
        anchor: first ? 'start' : last ? 'end' : 'middle',
        label: labels[index] ?? '',
      };
    });
    if (ticksFit(ticks, widest)) return ticks;
  }
  return [{ index: 0, x: '0.00%', anchor: 'start', label: labels[0] ?? '' }];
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

/** Exclusive end of a bucket, mirroring the server's one bucket-length owner. */
function bucketEnd(start: string, unit: 'hour' | 'day'): string {
  return new Date(Date.parse(start) + (unit === 'hour' ? 3_600_000 : 86_400_000)).toISOString();
}

function bucketGeometry(input: ChartInput, yMax: number): BucketGeometry[] {
  const count = input.buckets.length;
  const width = count > 0 ? 100 / count : 100;
  const y = (value: number): number => PLOT_BOTTOM - (value / yMax) * PLOT_HEIGHT;
  const previousTop = new Map<SeriesKey, number>();
  const previousHeight = new Map<SeriesKey, number>();

  return input.buckets.map((bucket, index) => {
    const left = index * width;
    const bands: BandGeometry[] = [];
    const joins: JoinGeometry[] = [];

    for (const band of bandsFor(bucket, input.kind)) {
      const top = y(band.to);
      const height = band.to - band.from;
      const previous = previousTop.get(band.key);
      // A zero-height band rides on the band below it, so its join would redraw
      // that band's edge in its own color (orange duplicates where none exist).
      // Only close it when it actually had height to close.
      const ridesOnBelow = height === 0 && (previousHeight.get(band.key) ?? 0) === 0;
      if (previous !== undefined && !ridesOnBelow && Math.abs(previous - top) > 0.01) {
        joins.push({ key: band.key, x: pct(left), from: round2(previous), to: round2(top) });
      }
      previousTop.set(band.key, top);
      previousHeight.set(band.key, height);
      if (band.to <= band.from) continue;
      bands.push({
        key: band.key,
        x: pct(left),
        x2: pct(left + width),
        width: pct(width),
        top: round2(top),
        height: round2(y(band.from) - top),
      });
    }

    return { index, x: pct(left), width: pct(width), bands, joins, tooltip: tooltip(bucket, input.kind) };
  });
}

function markerGeometry(input: ChartInput): ChartMarker[] {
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
    markers.push({
      version: marker.version,
      x,
      label: `v${marker.version}`,
      targetUrl: marker.targetUrl,
      createdAt: marker.createdAt,
      selected: marker.version === input.selectedVersion,
      anchor,
      lane,
    });
  }
  return markers;
}

export function buildChart(input: ChartInput): ChartModel {
  const count = input.buckets.length;
  const maxValue = Math.max(0, ...input.buckets.map((bucket) => stackTotal(bucket, input.kind)));
  const yMax = niceMax(maxValue);
  const yTicks = [yMax, yMax / 2, 0];
  const title = CHART_TITLES[input.kind];

  return {
    title,
    description: `${input.unit === 'hour' ? 'Hourly' : 'Daily'} step chart from ${input.range.from} to ${input.range.to}, ${count} buckets, times in UTC.`,
    yMax,
    yTicks,
    yAxisChars: Math.max(...yTicks.map((tick) => String(tick).length)),
    series: seriesFor(input.kind),
    markers: markerGeometry(input),
    buckets: bucketGeometry(input, yMax),
    axisTicks: axisTicks(input.buckets, input.unit),
    bucketCount: count,
  };
}
