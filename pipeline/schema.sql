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

-- One row per run of the ingest script, so we can always tell what was loaded and when.
create table if not exists ingest_runs (
    run_id      bigint generated always as identity primary key,
    finished_at timestamptz not null default now(),
    source      text not null,
    days        date[] not null,
    report      jsonb not null
);
