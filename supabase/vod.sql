-- Transfert direct des parties enregistrées, de l'ordinateur du coach à celui du joueur (1.6.78).
-- Les vidéos ne passent jamais par ce serveur : il garde seulement la proposition (titre, noms et tailles des
-- fichiers, notes du coach) et sert à mettre les deux apps en relation (offre, réponse, adresses réseau). Le fichier
-- part ensuite d'un ordinateur à l'autre (canal de données WebRTC), avec reprise si la connexion coupe.
-- À exécuter après schema.sql ; relançable sans risque.

create table if not exists public.vod_xfer (
  id bigserial primary key,
  player_id text not null references public.players(id) on delete cascade,
  meta jsonb not null default '{}'::jsonb,
  status text not null default 'attente' check (status in ('attente', 'en_cours', 'pause', 'fini', 'refuse', 'annule')),
  progress real not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.vod_xfer enable row level security;

create table if not exists public.vod_signals (
  id bigserial primary key,
  xfer_id bigint not null references public.vod_xfer(id) on delete cascade,
  dir text not null check (dir in ('p2c', 'c2p')),
  kind text not null,
  data jsonb,
  created_at timestamptz not null default now()
);
create index if not exists vod_signals_lookup on public.vod_signals (xfer_id, dir, id);
alter table public.vod_signals enable row level security;

create or replace function public._vod_put(p_id bigint, p_dir text, p_kind text, p_data jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
begin
  if not exists (select 1 from vod_xfer where id = p_id and status in ('attente', 'en_cours', 'pause')) then
    return jsonb_build_object('error', 'transfert_inconnu');
  end if;
  if length(coalesce(p_data, 'null'::jsonb)::text) > 20000 then return jsonb_build_object('error', 'requete_invalide'); end if;
  delete from vod_signals where created_at < now() - interval '2 hours';
  if (select count(*) from vod_signals where xfer_id = p_id) >= 600 then return jsonb_build_object('error', 'trop_de_messages'); end if;
  insert into vod_signals (xfer_id, dir, kind, data) values (p_id, p_dir, p_kind, p_data);
  return jsonb_build_object('ok', true);
end $$;

create or replace function public._vod_get(p_id bigint, p_dir text, p_after bigint) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object('messages', coalesce((
    select jsonb_agg(jsonb_build_object('id', id, 'kind', kind, 'data', data) order by id)
    from (select id, kind, data from vod_signals
          where xfer_id = p_id and dir = p_dir and id > coalesce(p_after, 0)
          order by id limit 100) m), '[]'::jsonb))
$$;

-- coach : propose une partie enregistrée à un joueur (rien n'est envoyé tant qu'il n'a pas accepté)
create or replace function public.coach_vod_offer(p_key text, p_player text, p_meta jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_id bigint;
begin
  if not public._coach_ok(p_key) then return jsonb_build_object('error', 'jeton_inconnu'); end if;
  if not exists (select 1 from players where id = p_player) then return jsonb_build_object('error', 'joueur_inconnu'); end if;
  if jsonb_typeof(p_meta) <> 'object' or length(p_meta::text) > 60000 then return jsonb_build_object('error', 'requete_invalide'); end if;
  delete from vod_xfer where created_at < now() - interval '30 days';
  if (select count(*) from vod_xfer where player_id = p_player and status in ('attente', 'en_cours', 'pause')) >= 20 then
    return jsonb_build_object('error', 'trop_de_transferts');
  end if;
  insert into vod_xfer (player_id, meta) values (p_player, p_meta) returning id into v_id;
  return jsonb_build_object('ok', true, 'id', v_id);
end $$;

create or replace function public.coach_vod_list(p_key text) returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  if not public._coach_ok(p_key) then return jsonb_build_object('error', 'jeton_inconnu'); end if;
  return jsonb_build_object('xfers', coalesce((
    select jsonb_agg(jsonb_build_object('id', id, 'playerId', player_id, 'vodId', meta->>'vodId', 'title', meta->>'title',
      'status', status, 'progress', progress, 'updatedAt', updated_at) order by id desc)
    from (select * from vod_xfer where created_at > now() - interval '30 days' order by id desc limit 200) x), '[]'::jsonb));
end $$;

create or replace function public.coach_vod_cancel(p_key text, p_id bigint) returns jsonb
language plpgsql security definer set search_path = public as $$
begin
  if not public._coach_ok(p_key) then return jsonb_build_object('error', 'jeton_inconnu'); end if;
  update vod_xfer set status = 'annule', updated_at = now() where id = p_id and status in ('attente', 'en_cours', 'pause');
  delete from vod_signals where xfer_id = p_id;
  return jsonb_build_object('ok', true);
end $$;

create or replace function public.coach_vod_send(p_key text, p_id bigint, p_kind text, p_data jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
begin
  if not public._coach_ok(p_key) then return jsonb_build_object('error', 'jeton_inconnu'); end if;
  if p_kind not in ('offer', 'ice', 'state') then return jsonb_build_object('error', 'requete_invalide'); end if;
  return public._vod_put(p_id, 'c2p', p_kind, p_data);
end $$;

create or replace function public.coach_vod_recv(p_key text, p_id bigint, p_after bigint) returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  if not public._coach_ok(p_key) then return jsonb_build_object('error', 'jeton_inconnu'); end if;
  return public._vod_get(p_id, 'p2c', p_after);
end $$;

-- joueur : ses propositions, sa réponse (recevoir, refuser), l'avancement, et la mise en relation
create or replace function public.vod_mine(p_token text) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare v_player text := public._player_of(p_token);
begin
  if v_player is null then return jsonb_build_object('error', 'session_expiree'); end if;
  return jsonb_build_object('xfers', coalesce((
    select jsonb_agg(jsonb_build_object('id', id, 'meta', meta, 'status', status, 'progress', progress, 'createdAt', created_at) order by id desc)
    from vod_xfer where player_id = v_player and status <> 'annule' and created_at > now() - interval '30 days'), '[]'::jsonb));
end $$;

create or replace function public.vod_set(p_token text, p_id bigint, p_status text, p_progress real) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_player text := public._player_of(p_token);
begin
  if v_player is null then return jsonb_build_object('error', 'session_expiree'); end if;
  if p_status not in ('en_cours', 'pause', 'fini', 'refuse') then return jsonb_build_object('error', 'requete_invalide'); end if;
  update vod_xfer set status = p_status, progress = greatest(0, least(1, coalesce(p_progress, progress))), updated_at = now()
  where id = p_id and player_id = v_player and status in ('attente', 'en_cours', 'pause');
  if not found then return jsonb_build_object('error', 'transfert_inconnu'); end if;
  if p_status in ('fini', 'refuse') then delete from vod_signals where xfer_id = p_id; end if;
  return jsonb_build_object('ok', true);
end $$;

create or replace function public.vod_send(p_token text, p_id bigint, p_kind text, p_data jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_player text := public._player_of(p_token);
begin
  if v_player is null then return jsonb_build_object('error', 'session_expiree'); end if;
  if p_kind not in ('ready', 'answer', 'ice', 'state') then return jsonb_build_object('error', 'requete_invalide'); end if;
  if not exists (select 1 from vod_xfer where id = p_id and player_id = v_player) then return jsonb_build_object('error', 'transfert_inconnu'); end if;
  return public._vod_put(p_id, 'p2c', p_kind, p_data);
end $$;

create or replace function public.vod_recv(p_token text, p_id bigint, p_after bigint) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare v_player text := public._player_of(p_token);
begin
  if v_player is null then return jsonb_build_object('error', 'session_expiree'); end if;
  if not exists (select 1 from vod_xfer where id = p_id and player_id = v_player) then return jsonb_build_object('error', 'transfert_inconnu'); end if;
  return public._vod_get(p_id, 'c2p', p_after);
end $$;

revoke all on function public._vod_put(bigint, text, text, jsonb) from public, anon, authenticated;
revoke all on function public._vod_get(bigint, text, bigint) from public, anon, authenticated;
revoke all on function public.coach_vod_offer(text, text, jsonb) from public;
revoke all on function public.coach_vod_list(text) from public;
revoke all on function public.coach_vod_cancel(text, bigint) from public;
revoke all on function public.coach_vod_send(text, bigint, text, jsonb) from public;
revoke all on function public.coach_vod_recv(text, bigint, bigint) from public;
revoke all on function public.vod_mine(text) from public;
revoke all on function public.vod_set(text, bigint, text, real) from public;
revoke all on function public.vod_send(text, bigint, text, jsonb) from public;
revoke all on function public.vod_recv(text, bigint, bigint) from public;
grant execute on function public.coach_vod_offer(text, text, jsonb) to anon, authenticated;
grant execute on function public.coach_vod_list(text) to anon, authenticated;
grant execute on function public.coach_vod_cancel(text, bigint) to anon, authenticated;
grant execute on function public.coach_vod_send(text, bigint, text, jsonb) to anon, authenticated;
grant execute on function public.coach_vod_recv(text, bigint, bigint) to anon, authenticated;
grant execute on function public.vod_mine(text) to anon, authenticated;
grant execute on function public.vod_set(text, bigint, text, real) to anon, authenticated;
grant execute on function public.vod_send(text, bigint, text, jsonb) to anon, authenticated;
grant execute on function public.vod_recv(text, bigint, bigint) to anon, authenticated;

notify pgrst, 'reload schema';
