-- Écran du joueur en direct (1.6.77) : pendant une partie personnalisée, l'app d'un joueur qui l'a accepté
-- (« Mon coach peut voir mon écran ») se signale ici ; l'app du coach voit qui est en partie et demande l'écran.
-- Ces tables ne servent qu'à mettre les deux apps en relation (offre, réponse, adresses réseau) :
-- l'image passe ensuite en direct d'un ordinateur à l'autre (WebRTC), jamais par ce serveur.
-- À exécuter après schema.sql ; relançable sans risque.

create table if not exists public.pov_live (
  player_id text primary key references public.players(id) on delete cascade,
  sid text not null,
  live boolean not null default false,
  info jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);
alter table public.pov_live enable row level security;

create table if not exists public.pov_signals (
  id bigserial primary key,
  player_id text not null references public.players(id) on delete cascade,
  sid text not null,
  dir text not null check (dir in ('p2c', 'c2p')),
  kind text not null,
  data jsonb,
  created_at timestamptz not null default now()
);
create index if not exists pov_signals_lookup on public.pov_signals (player_id, sid, dir, id);
alter table public.pov_signals enable row level security;

-- joueur : en partie personnalisée ou plus (sid : nouvelle session à chaque partie ; info : champion, mode, début)
create or replace function public.pov_set(p_token text, p jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_player text := public._player_of(p_token);
  v_sid text := p->>'sid';
begin
  if v_player is null then return jsonb_build_object('error', 'session_expiree'); end if;
  if coalesce(v_sid, '') !~ '^[a-f0-9]{16,64}$' or length(coalesce(p->'info', '{}'::jsonb)::text) > 2000 then
    return jsonb_build_object('error', 'requete_invalide');
  end if;
  -- nouvelle session : les messages de la précédente partent
  delete from pov_signals where player_id = v_player and sid <> v_sid;
  insert into pov_live (player_id, sid, live, info, updated_at)
  values (v_player, v_sid, coalesce((p->>'live')::boolean, false), coalesce(p->'info', '{}'::jsonb), now())
  on conflict (player_id) do update set sid = excluded.sid, live = excluded.live, info = excluded.info, updated_at = now();
  return jsonb_build_object('ok', true);
end $$;

create or replace function public._pov_put(p_player text, p_sid text, p_dir text, p_kind text, p_data jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
begin
  if not exists (select 1 from pov_live where player_id = p_player and sid = p_sid) then
    return jsonb_build_object('error', 'session_inconnue');
  end if;
  if length(coalesce(p_data, 'null'::jsonb)::text) > 20000 then return jsonb_build_object('error', 'requete_invalide'); end if;
  if (select count(*) from pov_signals where player_id = p_player and sid = p_sid) >= 400 then
    return jsonb_build_object('error', 'trop_de_messages');
  end if;
  delete from pov_signals where created_at < now() - interval '20 minutes';
  insert into pov_signals (player_id, sid, dir, kind, data) values (p_player, p_sid, p_dir, p_kind, p_data);
  return jsonb_build_object('ok', true);
end $$;

create or replace function public._pov_get(p_player text, p_sid text, p_dir text, p_after bigint) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object('messages', coalesce((
    select jsonb_agg(jsonb_build_object('id', id, 'kind', kind, 'data', data) order by id)
    from (select id, kind, data from pov_signals
          where player_id = p_player and sid = p_sid and dir = p_dir and id > coalesce(p_after, 0)
          order by id limit 100) m), '[]'::jsonb))
$$;

-- joueur : envoie (offre, adresses réseau, état) et lit les messages du coach
create or replace function public.pov_send(p_token text, p_sid text, p_kind text, p_data jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_player text := public._player_of(p_token);
begin
  if v_player is null then return jsonb_build_object('error', 'session_expiree'); end if;
  if p_kind not in ('offer', 'ice', 'state') then return jsonb_build_object('error', 'requete_invalide'); end if;
  return public._pov_put(v_player, p_sid, 'p2c', p_kind, p_data);
end $$;

create or replace function public.pov_recv(p_token text, p_sid text, p_after bigint) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare v_player text := public._player_of(p_token);
begin
  if v_player is null then return jsonb_build_object('error', 'session_expiree'); end if;
  return public._pov_get(v_player, p_sid, 'c2p', p_after);
end $$;

-- coach : joueurs en partie personnalisée qui partagent leur écran (signalés depuis moins de 3 min)
create or replace function public.coach_pov_list(p_key text) returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  if not public._coach_ok(p_key) then return jsonb_build_object('error', 'jeton_inconnu'); end if;
  return jsonb_build_object('live', coalesce((
    select jsonb_agg(jsonb_build_object('playerId', player_id, 'sid', sid, 'info', info, 'updatedAt', updated_at))
    from pov_live where live and updated_at > now() - interval '3 minutes'), '[]'::jsonb));
end $$;

-- coach : demande l'écran, répond, envoie ses adresses réseau, s'en va ; lit les messages du joueur
create or replace function public.coach_pov_send(p_key text, p_player text, p_sid text, p_kind text, p_data jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
begin
  if not public._coach_ok(p_key) then return jsonb_build_object('error', 'jeton_inconnu'); end if;
  if p_kind not in ('watch', 'answer', 'ice', 'bye') then return jsonb_build_object('error', 'requete_invalide'); end if;
  return public._pov_put(p_player, p_sid, 'c2p', p_kind, p_data);
end $$;

create or replace function public.coach_pov_recv(p_key text, p_player text, p_sid text, p_after bigint) returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  if not public._coach_ok(p_key) then return jsonb_build_object('error', 'jeton_inconnu'); end if;
  return public._pov_get(p_player, p_sid, 'p2c', p_after);
end $$;

revoke all on function public._pov_put(text, text, text, text, jsonb) from public, anon, authenticated;
revoke all on function public._pov_get(text, text, text, bigint) from public, anon, authenticated;
revoke all on function public.pov_set(text, jsonb) from public;
revoke all on function public.pov_send(text, text, text, jsonb) from public;
revoke all on function public.pov_recv(text, text, bigint) from public;
revoke all on function public.coach_pov_list(text) from public;
revoke all on function public.coach_pov_send(text, text, text, text, jsonb) from public;
revoke all on function public.coach_pov_recv(text, text, text, bigint) from public;
grant execute on function public.pov_set(text, jsonb) to anon, authenticated;
grant execute on function public.pov_send(text, text, text, jsonb) to anon, authenticated;
grant execute on function public.pov_recv(text, text, bigint) to anon, authenticated;
grant execute on function public.coach_pov_list(text) to anon, authenticated;
grant execute on function public.coach_pov_send(text, text, text, text, jsonb) to anon, authenticated;
grant execute on function public.coach_pov_recv(text, text, text, bigint) to anon, authenticated;
