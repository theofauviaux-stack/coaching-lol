-- App mobile du coach (1.6.86) : une web app sur iPhone qui regarde les écrans en direct des joueurs et les pros
-- en direct. Le téléphone n'a jamais le code ni la clé du coach : il a son propre jeton, haché ici, révocable
-- depuis l'app Mac, qui ne permet que de regarder (liste des directs, mise en relation, pros, notes).
-- Relier : l'app Mac crée un code de 8 caractères (valable 15 min, 3 téléphones au plus) ; le téléphone tire
-- son jeton au hasard et envoie le code et le haché de son jeton. Le jeton ne passe jamais en clair à la création.
-- À exécuter après schema.sql, analyses.sql et pov.sql ; relançable sans risque.

create table if not exists public.coach_phones (
  id uuid primary key default gen_random_uuid(),
  token_hash text unique,
  label text not null default 'iPhone',
  created_at timestamptz not null default now(),
  seen_at timestamptz
);
alter table public.coach_phones enable row level security;

create table if not exists public.phone_pairings (
  code_hash text primary key,
  until timestamptz not null,
  uses int not null default 0,
  created_at timestamptz not null default now()
);
alter table public.phone_pairings enable row level security;

create table if not exists public.phone_pair_tries (
  id bigserial primary key,
  at timestamptz not null default now()
);
alter table public.phone_pair_tries enable row level security;

-- notes prises sur le téléphone pendant un direct : l'app Mac les reprend et les range avec les siennes
create table if not exists public.phone_notes (
  id bigserial primary key,
  phone_id uuid not null references public.coach_phones(id) on delete cascade,
  player_id text not null references public.players(id) on delete cascade,
  game_id text not null,
  t real,
  approx boolean not null default false,
  text text not null,
  created_at timestamptz not null default now()
);
create index if not exists phone_notes_after on public.phone_notes (id);
alter table public.phone_notes enable row level security;

revoke all on public.coach_phones, public.phone_pairings, public.phone_pair_tries, public.phone_notes from public, anon, authenticated;

create or replace function public._hash(p text) returns text
language sql immutable as $$ select encode(sha256(coalesce(p, '')::bytea), 'hex') $$;

-- téléphone relié : son id (null sinon)
create or replace function public._phone_of(p_token text) returns uuid
language sql stable security definer set search_path = public as $$
  select id from coach_phones where token_hash = public._hash(p_token) and length(coalesce(p_token, '')) >= 32
$$;

-- coach (app Mac) : nouveau code pour relier un téléphone (p_code_hash : haché du code, que l'app montre)
create or replace function public.coach_phone_code(p_key text, p_code_hash text) returns jsonb
language plpgsql security definer set search_path = public as $$
begin
  if not public._coach_ok(p_key) then return jsonb_build_object('error', 'jeton_inconnu'); end if;
  if coalesce(p_code_hash, '') !~ '^[a-f0-9]{64}$' then return jsonb_build_object('error', 'requete_invalide'); end if;
  delete from phone_pairings where until < now();
  insert into phone_pairings (code_hash, until) values (p_code_hash, now() + interval '15 minutes')
  on conflict (code_hash) do update set until = excluded.until, uses = 0;
  return jsonb_build_object('ok', true, 'minutes', 15);
end $$;

create or replace function public.coach_phone_list(p_key text) returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  if not public._coach_ok(p_key) then return jsonb_build_object('error', 'jeton_inconnu'); end if;
  return jsonb_build_object('phones', coalesce((select jsonb_agg(jsonb_build_object('id', id, 'label', label, 'createdAt', created_at, 'seenAt', seen_at) order by created_at)
    from coach_phones where token_hash is not null), '[]'::jsonb));
end $$;

create or replace function public.coach_phone_revoke(p_key text, p_id uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
begin
  if not public._coach_ok(p_key) then return jsonb_build_object('error', 'jeton_inconnu'); end if;
  delete from coach_phones where id = p_id;
  return jsonb_build_object('ok', true);
end $$;

-- coach (app Mac) : notes des téléphones arrivées après p_after
create or replace function public.coach_phone_notes(p_key text, p_after bigint) returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  if not public._coach_ok(p_key) then return jsonb_build_object('error', 'jeton_inconnu'); end if;
  return jsonb_build_object('notes', coalesce((select jsonb_agg(jsonb_build_object('id', id, 'playerId', player_id, 'gameId', game_id, 't', t, 'approx', approx, 'text', text, 'at', created_at) order by id)
    from (select * from phone_notes where id > coalesce(p_after, 0) order by id limit 200) n), '[]'::jsonb));
end $$;

-- téléphone : se relie avec le code du Mac et le haché de son propre jeton
create or replace function public.phone_pair(p_code text, p_token_hash text, p_label text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_pair phone_pairings; v_id uuid;
begin
  delete from phone_pair_tries where at < now() - interval '15 minutes';
  if (select count(*) from phone_pair_tries) >= 30 then return jsonb_build_object('error', 'trop_essais'); end if;
  if coalesce(p_token_hash, '') !~ '^[a-f0-9]{64}$' then return jsonb_build_object('error', 'requete_invalide'); end if;
  select * into v_pair from phone_pairings where code_hash = public._hash(upper(regexp_replace(coalesce(p_code, ''), '[^A-Za-z0-9]', '', 'g'))) and until > now() for update;
  if v_pair.code_hash is null or v_pair.uses >= 3 then
    insert into phone_pair_tries default values;
    return jsonb_build_object('error', 'code_telephone');
  end if;
  update phone_pairings set uses = uses + 1 where code_hash = v_pair.code_hash;
  if (select count(*) from coach_phones where token_hash is not null) >= 8 then return jsonb_build_object('error', 'trop_de_telephones'); end if;
  insert into coach_phones (token_hash, label, seen_at) values (p_token_hash, left(coalesce(nullif(trim(p_label), ''), 'iPhone'), 40), now())
  returning id into v_id;
  return jsonb_build_object('ok', true, 'id', v_id);
end $$;

-- téléphone : toujours relié ? (et dernière visite, pour la liste du Mac)
create or replace function public.phone_hello(p_token text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_id uuid := public._phone_of(p_token); v_label text;
begin
  if v_id is null then return jsonb_build_object('error', 'telephone_inconnu'); end if;
  update coach_phones set seen_at = now() where id = v_id returning label into v_label;
  return jsonb_build_object('ok', true, 'label', v_label, 'players', coalesce((select jsonb_agg(jsonb_build_object('id', p.id, 'name', coalesce(nullif(split_part(p.riot_id, '#', 1), ''), p.id))) from players p), '[]'::jsonb));
end $$;

create or replace function public.phone_unpair(p_token text) returns jsonb
language plpgsql security definer set search_path = public as $$
begin
  delete from coach_phones where id = public._phone_of(p_token);
  return jsonb_build_object('ok', true);
end $$;

-- téléphone : écrans en direct (comme l'app Mac), mise en relation, pros en direct, notes
create or replace function public.phone_pov_list(p_token text) returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  if public._phone_of(p_token) is null then return jsonb_build_object('error', 'telephone_inconnu'); end if;
  return jsonb_build_object('live', coalesce((
    select jsonb_agg(jsonb_build_object('playerId', player_id, 'sid', sid, 'info', info, 'updatedAt', updated_at))
    from pov_live where live and updated_at > now() - interval '3 minutes'), '[]'::jsonb));
end $$;

create or replace function public.phone_pov_send(p_token text, p_player text, p_sid text, p_kind text, p_data jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
begin
  if public._phone_of(p_token) is null then return jsonb_build_object('error', 'telephone_inconnu'); end if;
  if p_kind not in ('watch', 'answer', 'ice', 'bye') then return jsonb_build_object('error', 'requete_invalide'); end if;
  return public._pov_put(p_player, p_sid, 'c2p', p_kind, p_data);
end $$;

create or replace function public.phone_pov_recv(p_token text, p_player text, p_sid text, p_after bigint) returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  if public._phone_of(p_token) is null then return jsonb_build_object('error', 'telephone_inconnu'); end if;
  return public._pov_get(p_player, p_sid, 'p2c', p_after);
end $$;

-- pros en direct : la dernière vue envoyée par l'app Mac du coach (ligne « pros-en-direct » des moments)
create or replace function public.phone_pros_live(p_token text) returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  if public._phone_of(p_token) is null then return jsonb_build_object('error', 'telephone_inconnu'); end if;
  return jsonb_build_object('view', (select data from moments where match_id = 'pros-en-direct' order by updated_at desc limit 1));
end $$;

create or replace function public.phone_note_add(p_token text, p_player text, p_game text, p_t real, p_approx boolean, p_text text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_id uuid := public._phone_of(p_token); v_note bigint;
begin
  if v_id is null then return jsonb_build_object('error', 'telephone_inconnu'); end if;
  if length(trim(coalesce(p_text, ''))) = 0 or length(p_text) > 500 or coalesce(p_game, '') !~ '^[A-Za-z0-9_-]{1,40}$'
     or not exists (select 1 from players where id = p_player) then
    return jsonb_build_object('error', 'requete_invalide');
  end if;
  if (select count(*) from phone_notes where created_at > now() - interval '1 day') >= 500 then return jsonb_build_object('error', 'trop_de_messages'); end if;
  delete from phone_notes where created_at < now() - interval '30 days';
  insert into phone_notes (phone_id, player_id, game_id, t, approx, text) values (v_id, p_player, p_game, p_t, coalesce(p_approx, false), trim(p_text))
  returning id into v_note;
  return jsonb_build_object('ok', true, 'id', v_note);
end $$;

revoke all on function public._hash(text) from public, anon, authenticated;
revoke all on function public._phone_of(text) from public, anon, authenticated;
revoke all on function public.coach_phone_code(text, text) from public;
revoke all on function public.coach_phone_list(text) from public;
revoke all on function public.coach_phone_revoke(text, uuid) from public;
revoke all on function public.coach_phone_notes(text, bigint) from public;
revoke all on function public.phone_pair(text, text, text) from public;
revoke all on function public.phone_hello(text) from public;
revoke all on function public.phone_unpair(text) from public;
revoke all on function public.phone_pov_list(text) from public;
revoke all on function public.phone_pov_send(text, text, text, text, jsonb) from public;
revoke all on function public.phone_pov_recv(text, text, text, bigint) from public;
revoke all on function public.phone_pros_live(text) from public;
revoke all on function public.phone_note_add(text, text, text, real, boolean, text) from public;
grant execute on function public.coach_phone_code(text, text) to anon, authenticated;
grant execute on function public.coach_phone_list(text) to anon, authenticated;
grant execute on function public.coach_phone_revoke(text, uuid) to anon, authenticated;
grant execute on function public.coach_phone_notes(text, bigint) to anon, authenticated;
grant execute on function public.phone_pair(text, text, text) to anon, authenticated;
grant execute on function public.phone_hello(text) to anon, authenticated;
grant execute on function public.phone_unpair(text) to anon, authenticated;
grant execute on function public.phone_pov_list(text) to anon, authenticated;
grant execute on function public.phone_pov_send(text, text, text, text, jsonb) to anon, authenticated;
grant execute on function public.phone_pov_recv(text, text, text, bigint) to anon, authenticated;
grant execute on function public.phone_pros_live(text) to anon, authenticated;
grant execute on function public.phone_note_add(text, text, text, real, boolean, text) to anon, authenticated;
