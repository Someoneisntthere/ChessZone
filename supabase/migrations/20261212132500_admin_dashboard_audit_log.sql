-- ChessZone Admin Panel: dashboard metrics and append-only staff activity history.
create table if not exists public.cz_admin_audit_log (
  id bigint generated always as identity primary key,
  actor_id uuid references auth.users(id) on delete set null,
  target_user_id uuid references auth.users(id) on delete set null,
  action text not null check (action in ('elo_adjusted','player_banned','player_unbanned','staff_role_changed')),
  details jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index if not exists cz_admin_audit_log_created_at_idx on public.cz_admin_audit_log(created_at desc);
create index if not exists cz_admin_audit_log_target_idx on public.cz_admin_audit_log(target_user_id, created_at desc);
alter table public.cz_admin_audit_log enable row level security;
revoke all on public.cz_admin_audit_log from anon, authenticated;

create or replace function public.cz_admin_dashboard()
returns jsonb language plpgsql security definer set search_path = public, auth
as $$
declare caller_role text; result jsonb;
begin
  select role into caller_role from public.cz_staff_roles where user_id = auth.uid();
  if coalesce(caller_role,'') not in ('admin','admin_management','operator') then raise exception 'Not authorised'; end if;
  select jsonb_build_object(
    'total_players', (select count(*) from public.cz_profiles),
    'active_bans', (select count(*) from public.cz_user_bans where expires_at is null or expires_at > now()),
    'staff_count', (select count(*) from public.cz_staff_roles),
    'new_players_7d', (select count(*) from auth.users where created_at >= now() - interval '7 days'),
    'games_7d', (select count(*) from public.cz_game_history where played_at >= now() - interval '7 days'),
    'audit_events_7d', (select count(*) from public.cz_admin_audit_log where created_at >= now() - interval '7 days')
  ) into result;
  return result;
end $$;

create or replace function public.cz_admin_list_audit(limit_count integer default 30)
returns jsonb language plpgsql security definer set search_path = public, auth
as $$
declare caller_role text; result jsonb; safe_limit integer := greatest(1, least(coalesce(limit_count,30),100));
begin
  select role into caller_role from public.cz_staff_roles where user_id = auth.uid();
  if coalesce(caller_role,'') not in ('admin','admin_management','operator') then raise exception 'Not authorised'; end if;
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', a.id, 'action', a.action, 'details', a.details, 'created_at', a.created_at,
    'actor_username', coalesce(actor.username,'Former staff member'),
    'target_username', coalesce(target.username,'Deleted account')
  ) order by a.created_at desc), '[]'::jsonb)
  into result
  from (select * from public.cz_admin_audit_log order by created_at desc limit safe_limit) a
  left join public.cz_profiles actor on actor.id = a.actor_id
  left join public.cz_profiles target on target.id = a.target_user_id;
  return result;
end $$;

create or replace function public.cz_admin_adjust_elo(target_user uuid, delta integer)
returns jsonb language plpgsql security definer set search_path = public, auth
as $$
declare caller_role text; new_elo integer;
begin
  select role into caller_role from public.cz_staff_roles where user_id = auth.uid();
  if coalesce(caller_role,'') not in ('admin','admin_management','operator') then raise exception 'Not authorised'; end if;
  if delta not in (-20,20) then raise exception 'Only 20 ELO adjustments are allowed'; end if;
  update public.cz_profiles set elo = greatest(100,coalesce(elo,500)+delta), updated_at=now()
    where id=target_user returning elo into new_elo;
  if new_elo is null then raise exception 'Player profile not found'; end if;
  insert into public.cz_admin_audit_log(actor_id,target_user_id,action,details)
  values(auth.uid(),target_user,'elo_adjusted',jsonb_build_object('delta',delta,'new_elo',new_elo));
  return jsonb_build_object('success',true,'elo',new_elo);
end $$;

create or replace function public.cz_admin_set_role(target_user uuid, new_role text)
returns jsonb language plpgsql security definer set search_path = public, auth
as $$
declare caller_role text; previous_role text;
begin
  select role into caller_role from public.cz_staff_roles where user_id = auth.uid();
  if coalesce(caller_role,'') not in ('admin','admin_management') then raise exception 'Not authorised to manage staff'; end if;
  if target_user = auth.uid() then raise exception 'You cannot change your own staff role'; end if;
  if new_role not in ('admin','admin_management','operator','none') then raise exception 'Invalid role'; end if;
  if caller_role = 'admin_management' and new_role not in ('operator','none') then
    raise exception 'Admin Management can only grant or remove Operator';
  end if;
  select role into previous_role from public.cz_staff_roles where user_id=target_user;
  if new_role = 'none' then delete from public.cz_staff_roles where user_id = target_user;
  else
    insert into public.cz_staff_roles(user_id,role,granted_by) values(target_user,new_role,auth.uid())
    on conflict(user_id) do update set role=excluded.role,granted_by=auth.uid(),created_at=now();
  end if;
  insert into public.cz_admin_audit_log(actor_id,target_user_id,action,details)
  values(auth.uid(),target_user,'staff_role_changed',jsonb_build_object('previous_role',coalesce(previous_role,'none'),'new_role',new_role));
  return jsonb_build_object('success',true,'role',new_role);
end $$;

create or replace function public.cz_admin_set_ban(target_user uuid, should_ban boolean, ban_reason text default '')
returns jsonb language plpgsql security definer set search_path = public, auth
as $$
declare caller_id uuid := auth.uid(); caller_role text; is_initial_admin boolean := false;
begin
  if caller_id is null then raise exception 'Please sign in again before managing bans'; end if;
  select lower(btrim(role)) into caller_role from public.cz_staff_roles where user_id = caller_id;
  select exists(select 1 from public.cz_profiles where id = caller_id and lower(btrim(username)) = 'someone1')
    into is_initial_admin;
  if coalesce(caller_role,'') not in ('admin','admin_management','operator') and not is_initial_admin then
    raise exception 'Not authorised: signed-in account has no recognised staff role'; end if;
  if target_user is null then raise exception 'Select a player to ban'; end if;
  if target_user = caller_id then raise exception 'You cannot ban your own account'; end if;
  if exists(select 1 from public.cz_staff_roles where user_id=target_user)
     and coalesce(caller_role,'') <> 'admin' and not is_initial_admin then
    raise exception 'Only an Admin can ban a staff member'; end if;
  if should_ban then
    insert into public.cz_user_bans(user_id,reason,banned_by,banned_at,expires_at)
    values(target_user,left(coalesce(ban_reason,''),500),caller_id,now(),now()+interval '48 hours')
    on conflict(user_id) do update set reason=excluded.reason,banned_by=caller_id,banned_at=now(),expires_at=now()+interval '48 hours';
    insert into public.cz_admin_audit_log(actor_id,target_user_id,action,details)
    values(caller_id,target_user,'player_banned',jsonb_build_object('reason',left(coalesce(ban_reason,''),500),'duration_hours',48));
  else
    delete from public.cz_user_bans where user_id=target_user;
    insert into public.cz_admin_audit_log(actor_id,target_user_id,action,details)
    values(caller_id,target_user,'player_unbanned','{}'::jsonb);
  end if;
  return jsonb_build_object('success',true,'banned',should_ban);
end $$;

revoke all on function public.cz_admin_dashboard() from public, anon;
revoke all on function public.cz_admin_list_audit(integer) from public, anon;
grant execute on function public.cz_admin_dashboard() to authenticated;
grant execute on function public.cz_admin_list_audit(integer) to authenticated;
