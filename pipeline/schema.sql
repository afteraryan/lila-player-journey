-- Database tables for the player journey tool (Postgres).
-- Safe to run many times: it only creates what is missing.

-- One row per map, with the numbers needed to place game coordinates on its picture.
create table if not exists maps (
    map_id     text primary key,
    name       text not null,
    scale      real not null,      -- world units covered by the picture, edge to edge
    origin_x   real not null,      -- world x at the picture's left edge
    origin_z   real not null,      -- world z at the picture's bottom edge
    image      text not null,      -- path of the picture the website shows
    heat_grid  smallint not null   -- heatmap cells per side
);

-- One row per match.
create table if not exists matches (
    match_id     uuid primary key,
    map_id       text not null references maps,
    day          date not null,          -- UTC date the match ended on (how LILA files its data)
    started_at   timestamptz not null,
    ended_at     timestamptz not null,
    duration_s   integer not null,
    humans       integer not null,
    bots         integer not null,       -- bots whose movement was recorded, not all bots in the match
    kills        integer not null,       -- by humans
    deaths       integer not null,       -- of humans, storm included
    storm_deaths integer not null,
    loot         integer not null
);
create index if not exists matches_map_day on matches (map_id, day, started_at);

-- One row per player in a match. j numbers the players inside a match from 0.
create table if not exists journeys (
    match_id      uuid not null references matches on delete cascade,
    j             smallint not null,
    user_id       text not null,
    is_bot        boolean not null,      -- LILA's rule: numeric id = bot, UUID = human
    mixed_signals boolean not null,      -- id says bot but the events are human-style, or the reverse
    outcome       text not null,         -- killed_by_bot, killed_by_player, killed_by_storm, killed, alive_at_last_sample
    first_t       integer not null,      -- seconds since the match started
    last_t        integer not null,
    n_positions   integer not null,
    kills         integer not null,
    loot          integer not null,
    primary key (match_id, j)
);
create index if not exists journeys_user on journeys (user_id);

-- Movement samples, about one every 5 seconds per player.
create table if not exists positions (
    match_id uuid not null,
    j        smallint not null,
    seq      integer not null,           -- order inside the journey
    t        integer not null,           -- seconds since the match started
    x        real not null,              -- world coordinates as recorded
    y        real not null,              -- height
    z        real not null,
    u        real not null,              -- position on the minimap, 0 to 1 from the left
    v        real not null,              -- position on the minimap, 0 to 1 from the top
    primary key (match_id, j, seq),
    foreign key (match_id, j) references journeys on delete cascade
);

-- Kills, deaths, loot and storm deaths. Coordinates are where the player who
-- logged the event was standing.
create table if not exists events (
    event_id bigint generated always as identity primary key,
    match_id uuid not null,
    j        smallint not null,
    t        integer not null,
    kind     text not null,              -- the raw event name: Kill, Killed, BotKill, BotKilled, KilledByStorm, Loot
    n        integer not null,           -- how many identical rows this event stands for
    x        real not null,
    y        real not null,
    z        real not null,
    u        real not null,
    v        real not null,
    map_id   text not null,              -- copied from the match so map-wide questions need no join
    day      date not null,
    is_bot   boolean not null,
    foreign key (match_id, j) references journeys on delete cascade
);
create index if not exists events_map_day_kind on events (map_id, day, kind);
create index if not exists events_match on events (match_id);

-- Heatmaps, counted once at load time. A heatmap for any date range is the sum
-- of these small rows, so its cost does not grow with the raw data.
create table if not exists heat_cells (
    map_id text not null references maps,
    day    date not null,
    layer  text not null,                -- traffic, kills, deaths, storm, loot, last_seen
    actor  text not null,                -- human or bot
    gx     smallint not null,            -- cell column, 0 = left
    gy     smallint not null,            -- cell row, 0 = top
    n      integer not null,
    primary key (map_id, day, layer, actor, gx, gy)
);

-- ---------------------------------------------------------------------------
-- Added for the viewer (29 Nov 2026). Everything below only adds: no existing
-- column changes meaning, so the API that reads the tables above keeps working.
-- `create table if not exists` does not change a table that already exists,
-- so new columns of old tables are added with `add column if not exists`.
-- ---------------------------------------------------------------------------

-- The website's date of a match and the numbers behind its Match Data Score.
alter table matches add column if not exists local_day date;     -- local date (UTC+8) the match started: the website's date filter
alter table matches add column if not exists files     integer;  -- players with a file (humans plus bots)
alter table matches add column if not exists fights    integer;  -- kill and death rows a human logged (no storm, no bot-on-bot)
alter table matches add column if not exists both_logged integer; -- of those, how many the other side's file also logged (2 s)
create index if not exists matches_map_local_day on matches (map_id, local_day, started_at);

-- The longest line drawn between two samples of one journey on this map (two
-- samples at most 60 s apart), as a fraction of the minimap. A route can only
-- cross a rectangle if one of its samples lies within this distance of it,
-- so "which routes pass through this box" needs to look only that far.
alter table maps add column if not exists max_step real;

-- So "everything inside this rectangle of this map" needs no join and uses an index.
alter table positions add column if not exists map_id text;
create index if not exists positions_map_uv on positions (map_id, u, v);
create index if not exists events_map_uv on events (map_id, u, v);

-- Heatmaps counted per match, so a heatmap can follow the match filters
-- (players, duration, unticked matches). Layers: traffic, samples, kills,
-- deaths, killed, storm, loot, last_seen (see pipeline/transform.py).
create table if not exists heat_match_cells (
    match_id uuid not null references matches on delete cascade,
    layer    text not null,
    actor    text not null,                -- human or bot: who logged the row
    gx       smallint not null,
    gy       smallint not null,
    n        integer not null,
    primary key (match_id, layer, actor, gx, gy)
);

-- The same summed per map and local day: the common case of a heatmap
-- filtered by map and dates only. Equals the sum of heat_match_cells over the
-- matches of that local day (checked by validate.py and load.py).
create table if not exists heat_cells_local_day (
    map_id    text not null references maps,
    local_day date not null,
    layer     text not null,
    actor     text not null,
    gx        smallint not null,
    gy        smallint not null,
    n         integer not null,
    primary key (map_id, local_day, layer, actor, gx, gy)
);

-- Places where many journeys began (pipeline/spawns.py). Counted over every
-- loaded day; they do not follow the match filters.
create table if not exists spawn_areas (
    map_id           text not null references maps,
    area_id          text not null,        -- H1, H2... for humans, B1, B2... for bots, most starts first
    actor            text not null,        -- human or bot
    starts           integer not null,     -- journeys that began here
    u                real not null,        -- centre on the minimap, 0 to 1 from the left
    v                real not null,        -- 0 to 1 from the top
    world_x          real not null,
    world_z          real not null,
    died             integer,              -- humans only: journeys with a death row
    died_first_3_min integer,              -- humans only: of those, dead within 3 minutes of their first row
    reached_exit     integer,              -- humans only: inferred extracted
    disappeared      integer,              -- humans only: inferred disappeared (fall deaths included)
    primary key (map_id, area_id)
);

-- The inferred layer (pipeline/infer.py). LILA's rows are never changed;
-- everything we work out from them lives here, with its evidence.
create table if not exists inference_rules (
    type       text primary key,           -- exit_zone, extracted, disappeared, ...
    name       text not null,
    how        text not null,              -- the rule in one or two plain sentences
    confidence text not null               -- sure, likely or assumption
);

create table if not exists exit_zones (
    map_id        text not null references maps,
    zone_id       text not null,           -- exit1, exit2...
    confidence    text not null,           -- likely or assumption
    name          text not null,           -- "likely exit" or "possible exit"
    x             real not null,
    z             real not null,
    u             real not null,
    v             real not null,
    journeys      integer not null,
    median_minute real not null,
    days          integer not null,
    spread        real not null,           -- world units from the centre to the furthest end in the zone
    primary key (map_id, zone_id)
);

create table if not exists inferences (
    inference_id bigint generated always as identity primary key,
    map_id       text not null references maps,
    match_id     uuid not null,
    j            smallint not null,
    user_id      text not null,
    type         text not null references inference_rules,
    t            integer not null,         -- seconds since the match started
    u            real not null,
    v            real not null,
    confidence   text not null,
    other_side   text,                     -- untracked_opponent only: "untracked bot" or "untracked human"
    text         text not null,            -- one plain sentence for the hover card
    evidence     jsonb not null,
    foreign key (match_id, j) references journeys on delete cascade
);
create index if not exists inferences_map_type on inferences (map_id, type);
create index if not exists inferences_match on inferences (match_id, j);
create index if not exists inferences_user on inferences (user_id);

-- Per map totals the inferred step printed (including combat rows checked,
-- which the items alone cannot give back).
create table if not exists inference_counts (
    map_id text primary key references maps,
    counts jsonb not null
);

-- One row per run of the ingest script, so we can always tell what was loaded and when.
create table if not exists ingest_runs (
    run_id      bigint generated always as identity primary key,
    finished_at timestamptz not null default now(),
    source      text not null,
    days        date[] not null,
    report      jsonb not null
);
