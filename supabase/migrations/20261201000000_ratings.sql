-- Elo ratings, per player per game. Written by the API (service role) after each rated game.
alter table public.game_stats
  add column rating integer not null default 1200 check (rating >= 0),
  add column rated_games integer not null default 0 check (rated_games >= 0);
