-- Coaching LoL 1.6.76 : mise à jour de l'envoi du coach (à exécuter une fois dans Supabase › SQL Editor ; relançable).
-- 1) l'envoi n'écrit plus que ce qui a changé (environ 3 fois moins d'écritures) ;
-- 2) 30 s pour l'envoi du coach (les appels publics sont coupés à 3 s par Supabase), les autres fonctions gardent leur limite.

-- 1.6.76 : seulement ce qui a changé est écrit (ajouts, changements, retraits),
-- au lieu de tout effacer puis tout réécrire : environ 3 fois moins d'écritures, moins de risque de dépasser le temps.
create or replace function public.admin_push(p jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
begin
  if coalesce(p->>'coachCode', '') ~ '^[0-9]{4}$' then
    insert into coach (id, code_hash) values (1, hash_code(p->>'coachCode'))
    on conflict (id) do update set code_hash = excluded.code_hash where coach.code_hash is distinct from excluded.code_hash;
  end if;

  -- joueurs : on garde les lignes existantes (leurs réservations y sont rattachées), on retire les supprimés
  delete from players where id not in (select x->>'id' from jsonb_array_elements(coalesce(p->'players', '[]'::jsonb)) x);
  -- code changé : libéré d'abord (évite un conflit passager si deux joueurs échangent leurs codes)
  update players pl set code_hash = null
  from (select x->>'id' as id, case when coalesce(x->>'code', '') ~ '^[0-9]{4}$' then hash_code(x->>'code') end as h
        from jsonb_array_elements(coalesce(p->'players', '[]'::jsonb)) x) i
  where pl.id = i.id and pl.code_hash is not null and pl.code_hash is distinct from i.h;
  insert into players (id, riot_id, code_hash, data, updated_at)
  select x->>'id', x->>'riotId',
         case when coalesce(x->>'code', '') ~ '^[0-9]{4}$' then hash_code(x->>'code') end,
         x - 'code', now()
  from jsonb_array_elements(coalesce(p->'players', '[]'::jsonb)) x
  on conflict (id) do update set riot_id = excluded.riot_id, code_hash = excluded.code_hash, data = excluded.data, updated_at = now()
  where players.riot_id is distinct from excluded.riot_id or players.code_hash is distinct from excluded.code_hash or players.data is distinct from excluded.data;

  with inc as materialized (
    select x->>'playerId' as player_id, x->>'matchId' as match_id, (x->>'date')::bigint as date, x as data
    from jsonb_array_elements(coalesce(p->'games', '[]'::jsonb)) x
    where x->>'playerId' in (select id from players)
  ), gone as (
    delete from games g where not exists (select 1 from inc i where i.player_id = g.player_id and i.match_id = g.match_id)
  )
  insert into games (player_id, match_id, date, data) select player_id, match_id, date, data from inc
  on conflict (player_id, match_id) do update set date = excluded.date, data = excluded.data
  where games.data is distinct from excluded.data;

  with inc as materialized (
    select x->>'playerId' as player_id, (x->>'date')::bigint as date, x as data
    from jsonb_array_elements(coalesce(p->'ranks', '[]'::jsonb)) x
    where x->>'playerId' in (select id from players)
  ), gone as (
    delete from ranks r where not exists (select 1 from inc i where i.player_id = r.player_id and i.date = r.date)
  )
  insert into ranks (player_id, date, data) select player_id, date, data from inc
  on conflict (player_id, date) do update set data = excluded.data where ranks.data is distinct from excluded.data;

  with inc as materialized (
    select x->>'id' as id, x->>'playerId' as player_id, x as data
    from jsonb_array_elements(coalesce(p->'sessions', '[]'::jsonb)) x
    where x->>'playerId' in (select id from players)
  ), gone as (
    delete from sessions s where not exists (select 1 from inc i where i.id = s.id)
  )
  insert into sessions (id, player_id, data) select id, player_id, data from inc
  on conflict (id) do update set player_id = excluded.player_id, data = excluded.data
  where sessions.player_id is distinct from excluded.player_id or sessions.data is distinct from excluded.data;

  insert into meta (id, pushed_at, settings) values (1, now(), coalesce(p->'settings', '{}'::jsonb))
  on conflict (id) do update set pushed_at = now(), settings = excluded.settings;
  return jsonb_build_object('ok', true, 'players', (select count(*) from players), 'games', (select count(*) from games));
end $$;

alter function public.coach_push(text, jsonb) set statement_timeout = '30s';
notify pgrst, 'reload schema';
