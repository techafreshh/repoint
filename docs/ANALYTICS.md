# Analytics

How Repoint turns the append-only `hits` log into the numbers on the dashboard
and on `/links/:slug`. The short version: every number is derived from the raw
rows at read time - there is no counter table to drift.

## What a click means

A click is one HTTP request that reached the redirect (`GET`/`HEAD /:slug`),
answered with a `302` (or a `410` for an expired/removed link). It is not a
person and it is not a view: a video may never have been watched, and a chat
preview may have fetched the link with no human involved.

Honest limits, kept next to the chart and in the PRD:

- A click does not prove a human watched the video.
- The user-agent is self-reported: bots can look human and humans can look like
  bots. Bot labels are best-effort, never authoritative.
- In-app browsers and chat previews fetch links without a human.
- Chat platforms cache previews outside server control; a preview may still
  show the old title after a swap even though the click goes to the new target.
- Without raw IPs, "unique visitor" is only a same-day approximation (the
  visitor hash rotates with a daily salt).
- Cross-day unique visitors are not computable: the daily salt rotates at UTC
  midnight, so the same person hashes differently on each day. The 30-second
  duplicate check is the one exception: when its window crosses midnight it
  also looks up the previous day's hash. That hash is derived for the lookup
  only - never stored, logged or exported - so it restores the duplicate flag
  without linking the two days.

## Categories

The three categories partition the raw log. Bot first: a bot that repeats
inside the dedupe window is a bot hit, never a duplicate. A request is a bot
when either signal says so: a named bot rule matched (`bot_name`) or the
device classifier recognized a non-browser client (`device_class = 'bot'`,
which covers curl, wget and headless Chrome). A `NULL` device class - rows
written before the column existed - counts as non-bot.

| Category | Predicate | Meaning |
|---|---|---|
| Human | `COALESCE(device_class, '') <> 'bot' AND bot_name IS NULL AND is_duplicate = 0` | A request that was neither bot-classified nor a 30-second repeat. |
| Bot | `device_class = 'bot' OR bot_name IS NOT NULL` | A crawler, preview unfurler or other bot, named or only device-classified. |
| Duplicate | `COALESCE(device_class, '') <> 'bot' AND bot_name IS NULL AND is_duplicate = 1` | Same visitor hash and link within 30 seconds of an earlier hit; across UTC midnight the previous day's hash also counts. |

The predicates live once in `src/hits/metrics.ts`; the dashboard link list and
the analytics queries both interpolate them. The same module owns the
best-effort label the raw table and exports show: the named rule when it
matched, `unlabeled` for a device-classified bot with no name, and `null` for
a non-bot row.

## Buckets and swap markers

- Ranges up to 48 hours are bucketed hourly, longer ranges daily, always in
  UTC. Buckets are gap-filled, so a quiet hour is a zero-valued bucket, not a
  straight line between distant hits.
- Each target version from `link_targets.created_at` is a vertical marker
  labeled `v1`, `v2`, ... A marker is shown when its timestamp is inside the
  selected range; the selected version is emphasized.
- A marker is positioned against the plotted bucket grid (first bucket start
  through the end of the last bucket), not the raw filter range: with a
  mid-bucket `from`, it still sits inside the bucket that contains it.
- A zero-height series is skipped: a quiet hour draws no band and no
  horizontal segment at zero. Zero is carried by the dashed baseline at the
  bottom of the plot and by the vertical joins at the bucket edges - the step
  line drops to the baseline on entering a quiet hour and rises again on
  leaving it, so the joins and the baseline carry the line across it. In the
  stacked view a zero-height band draws no join of its own, so it cannot
  overdraw the band it rides on in its own color. The y axis labels the
  baseline `0`, and the `View as table` rows show the zero counts.
- The per-bucket hover title names the version live at the bucket start.
- X-axis labels are planned against the 360px floor: the first and last ticks
  pin to the plot edges, and the tick count drops until neighbouring labels
  keep at least 8px, so a longer label costs a tick instead of a collision.
  The `View as table` rows keep every bucket.

## Filters

`GET /links/:slug` accepts ordinary query parameters, so the form works
without JavaScript:

| Parameter | Aliases | Values | Default |
|---|---|---|---|
| `from` | `start` | `YYYY-MM-DD`, `YYYY-MM-DDTHH:mm[:ss[.sss]]` (UTC), or an ISO timestamp with a timezone | start of the data extent, clamped so the date-only form stays within 366 days |
| `to` | `end` | same; date-only `to` covers the whole UTC day | now (or the latest data point) |
| `kind` | `type`, `filter` | `human`, `bot`, `all` | `human` |
| `version` | `target` | an existing target version number | all versions |
| `stacked` | - | `1`/`true` maps to `kind=all` | - |

Bounds are inclusive, a reversed range or one longer than 366 days is rejected,
and an unknown kind or version renders `Could not load analytics` inline while
the rest of the page keeps working. The parser lives in `src/hits/filters.ts`
and is shared by the dashboard and the export API. An offset-less timestamp is
read as UTC,
because the dashboard reads and writes UTC everywhere. Target versions are
never pruned, so a link older than the cap defaults to its last year instead of
failing its own validation - the default leaves a day of headroom for
hand-typed date-only bounds, whose `to` covers its whole UTC day. The default is
therefore a window, not an all-time total: when it hides hits, the summary says
`Showing the last year only` while the dashboard count stays all-time.

The filter form pre-fills exact UTC instants in `datetime-local` controls, so
re-applying it unchanged submits the same range it displayed.

A filter that excludes every hit is not an empty link: the summary shows
`0 / 0 / 0`, the chart keeps its axes and any swap markers inside the range, and
a `No clicks in this range` note explains the zeros. `No clicks yet` is only
shown when the link has no hits at all.

**The summary is never filtered by kind.** It always shows human, bot and
duplicate totals for the selected date range and version, so the default page
still answers "10 human, 3 bot, 2 duplicates". `kind` only selects which
series the chart draws (`human`, `bot`, or the stacked `all`). The legend lists
exactly those drawn series, and every kind draws at least one, so it is never
empty.

## Reconciliation

The chart and the summary come from the same buckets, and the dashboard list
uses the same human predicate without a range clause. The summary reconciles
against the raw log inside its range; the dashboard row is the all-time count:

```sql
-- Human clicks inside the analytics range :from..:to (chart and summary)
SELECT count(*) FROM hits
WHERE link_id = L AND COALESCE(device_class, '') <> 'bot'
  AND bot_name IS NULL AND is_duplicate = 0
  AND ts >= :from AND ts <= :to;

-- Bot hits inside the range
SELECT count(*) FROM hits
WHERE link_id = L AND (device_class = 'bot' OR bot_name IS NOT NULL)
  AND ts >= :from AND ts <= :to;

-- Duplicates inside the range
SELECT count(*) FROM hits
WHERE link_id = L AND COALESCE(device_class, '') <> 'bot'
  AND bot_name IS NULL AND is_duplicate = 1
  AND ts >= :from AND ts <= :to;

-- The dashboard link row: the same predicates, no range clause
SELECT count(*) FROM hits
WHERE link_id = L AND COALESCE(device_class, '') <> 'bot'
  AND bot_name IS NULL AND is_duplicate = 0;
```

The first three equal the rendered summary for the same range; the last equals
the dashboard row's `Human clicks`. All four agree only while the range covers
the whole retained log. The default analytics range is the data extent clamped
to 366 days (`MAX_RANGE_DAYS`), while the dashboard row counts every retained
human hit - so with `RETENTION_DAYS` above 365 a hit can sit outside the default
window and the numbers legitimately differ. The analytics section then shows a
`Showing the last year only` note explaining the two scopes and pointing at an
explicit range or the raw export (the raw-hit table shares the capped default;
export defaults to the full extent). An explicitly chosen range is not flagged:
it is reconciled exactly as submitted.

An integration test seeds a synthetic 10 human / 3 bot / 2 duplicate dataset and
asserts the rendered summary, the dashboard row and the literal SQL above
against each other. A second test ages one hit past the cap and proves the
default summary is the bounded window (with the note), an explicit range around
the old day matches the range-scoped SQL, and the dashboard row stays all-time.

## Retention

Hits are append-only; only the retention job removes rows. It runs once at
boot and every 24 hours, deleting `hits` older than `RETENTION_DAYS` (default
30, must be a positive integer). The cutoff is strict: a hit exactly
`RETENTION_DAYS` old is kept. Links, target versions and events are never
deleted, so a link's history survives its hits aging out. A retention window
longer than the analytics range cap is explained by the page's
`Showing the last year only` note - see [Reconciliation](#reconciliation).
Each run logs a single JSON line with the deleted row count - `{"deleted":4}` -
and nothing from the hit content (no user-agent, referer or visitor hash). An
invalid `RETENTION_DAYS` stops the app at startup instead of defaulting.

No IP address is stored anywhere - visitor identity is a truncated HMAC with a
daily-rotated salt.

## Raw hits and export

The chart is a view; the raw log is the evidence. `/links/:slug` renders a
collapsible `Raw hits` card below analytics with one row per request that
reached the redirect - bots and duplicates included, labeled and never hidden:

| Column | Source |
|---|---|
| Timestamp | `hits.ts`, UTC with seconds (`YYYY-MM-DD HH:MM:SS UTC`) |
| Method / Path | `hits.method`, `hits.path` (query string stripped) |
| Status | `hits.status` |
| Device | `hits.device_class` |
| Bot | `hits.bot_name` (best-effort) else `unlabeled` when `hits.device_class = 'bot'`, else `Human` |
| Version | the immutable `link_targets.version` that answered |
| Duplicate | `hits.is_duplicate` - same visitor hash within 30 seconds (the previous day's hash also counts across UTC midnight) |
| Visitor hash | `hits.visitor_hash`, truncated in the cell with the full value in `title` |

The table shares the analytics filters (`from`, `to`, `kind`, `version`, with the
same aliases and a 366-day cap), except that `kind` defaults to `all`: the raw
view shows everything unless the owner narrows it. It renders the newest 100
rows and states how many of the total it shows; the export is uncapped. Filter
errors render inline with disabled export buttons, and a broken `hits` read
never takes down analytics, the repoint form or the target history.

### Export endpoints

| Endpoint | Body |
|---|---|
| `GET /api/links/:slug/hits.csv` | `ts,method,path,status,ua,referer,device,bot,target_version,visitor_hash,duplicate` header, one line per hit |
| `GET /api/links/:slug/hits.json` | array of objects with the same 11 keys |

Both are owner-only and carry the same filters. Their default window is the
full hit extent - the export has no 366-day chart cap, so an old hit is never
silently dropped - and every kind and version is included unless filtered:

- no session -> `401`
- unknown slug -> `404`
- a session that does not own the link -> `403`
- an invalid filter -> `400 {error: "invalid_filters", field, message}`

CSV follows RFC 4180: fields containing a comma, quote, CR or LF are quoted and
embedded quotes are doubled; `null` is an empty field; `duplicate` is
`true`/`false`; lines end with `\n` and the file ends with a trailing newline.
JSON keeps the PRD types: strings or `null` for optional fields, `status` a
number or `null`, `target_version` a number and `duplicate` a boolean.
Rows are newest first in both formats (`ts DESC, id DESC`), the same order as
the raw-hit table.

Values are exported verbatim for fidelity - no spreadsheet-formula rewriting.
The one derived field is `bot`: it is the effective best-effort label from the
categories above (named rule, else `unlabeled` for a device-classified bot,
else `null`), while `ua` and `device` stay exactly as stored. Open an export
from an untrusted link with the same care as any untrusted spreadsheet.
