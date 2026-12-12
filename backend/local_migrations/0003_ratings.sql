-- Elo ratings, per player per game. Same columns as the Supabase migration 20261201000000_ratings.sql.
alter table game_stats add column rating integer not null default 1200 check (rating >= 0);
alter table game_stats add column rated_games integer not null default 0 check (rated_games >= 0);
