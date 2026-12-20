import {
  AXIS_LABEL_Y,
  CHART_HEIGHT,
  PLOT_BOTTOM,
  PLOT_HEIGHT,
  PLOT_TOP,
  pct,
  type ChartModel,
  type SeriesKey,
} from './chart';

const STROKE: Record<SeriesKey, string> = {
  human: 'stroke-chart-human',
  bot: 'stroke-chart-bot',
  duplicate: 'stroke-chart-duplicate',
};

const FILL: Record<SeriesKey, string> = {
  human: 'fill-chart-human',
  bot: 'fill-chart-bot',
  duplicate: 'fill-chart-duplicate',
};

/** Draws the geometry from chart.ts; every number is computed there. */
export function AnalyticsChart({ model, kind }: { model: ChartModel; kind: string }) {
  const chart = model;
  return (
    <svg
      width="100%"
      height={CHART_HEIGHT}
      role="img"
      aria-labelledby="analytics-chart-title analytics-chart-desc"
      data-chart-kind={kind}
      className="min-w-0"
    >
      <title id="analytics-chart-title">{chart.title}</title>
      <desc id="analytics-chart-desc">{chart.description}</desc>

      <line
        x1="0"
        x2="100%"
        y1={PLOT_BOTTOM}
        y2={PLOT_BOTTOM}
        className="stroke-neutral-900/20 dark:stroke-neutral-100/20"
        strokeDasharray="4 4"
      />

      {chart.buckets.map((bucket) => (
        <g key={bucket.index}>
          {bucket.joins.map((join) => (
            <line
              key={`join-${join.key}`}
              data-series-join={join.key}
              x1={join.x}
              x2={join.x}
              y1={join.from}
              y2={join.to}
              className={STROKE[join.key]}
              strokeWidth={2}
            />
          ))}
          {bucket.bands.map((band) => (
            <g key={band.key}>
              <rect
                data-band={band.key}
                x={band.x}
                y={band.top}
                width={band.width}
                height={band.height}
                className={FILL[band.key]}
                fillOpacity={0.18}
              />
              <line
                data-series={band.key}
                x1={band.x}
                x2={band.x2}
                y1={band.top}
                y2={band.top}
                className={STROKE[band.key]}
                strokeWidth={2}
              />
            </g>
          ))}
          <rect
            data-bucket-hit={bucket.index}
            x={bucket.x}
            y={PLOT_TOP}
            width={bucket.width}
            height={PLOT_HEIGHT}
            fill="transparent"
          >
            <title>{bucket.tooltip}</title>
          </rect>
        </g>
      ))}

      {chart.markers.map((marker) => (
        <g
          key={marker.version}
          data-marker={`v${marker.version}`}
          data-marker-x={marker.x.toFixed(2)}
          data-marker-selected={marker.selected ? 'true' : undefined}
        >
          <title>{`v${marker.version} - ${marker.targetUrl}`}</title>
          <line
            x1={pct(marker.x)}
            x2={pct(marker.x)}
            y1={PLOT_TOP}
            y2={PLOT_BOTTOM}
            className={
              marker.selected
                ? 'stroke-[var(--rb-accent)]'
                : 'stroke-neutral-400 dark:stroke-neutral-500'
            }
            strokeWidth={marker.selected ? 2 : 1}
            strokeDasharray="4 4"
          />
          <text
            x={pct(marker.x)}
            y={marker.lane === 0 ? 20 : 36}
            textAnchor={marker.anchor}
            className={
              marker.selected
                ? 'fill-neutral-900 stroke-white font-mono dark:fill-neutral-100 dark:stroke-neutral-900'
                : 'fill-neutral-500 stroke-white font-mono dark:fill-neutral-400 dark:stroke-neutral-900'
            }
            fontSize={14}
            strokeWidth={3}
            paintOrder="stroke"
          >
            {marker.label}
          </text>
        </g>
      ))}

      {chart.axisTicks.map((tick) => (
        <text
          key={tick.index}
          data-axis-tick={tick.index}
          x={tick.x}
          y={AXIS_LABEL_Y}
          textAnchor={tick.anchor}
          className="fill-neutral-500 font-mono text-[14px] dark:fill-neutral-400"
        >
          {tick.label}
        </text>
      ))}
    </svg>
  );
}
