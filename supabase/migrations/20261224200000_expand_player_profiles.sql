alter table public.cz_profiles
  add column if not exists bio text not null default '',
  add column if not exists location text not null default '',
  add column if not exists created_at timestamptz not null default now();

update public.cz_profiles p
set created_at = coalesce(u.created_at, p.created_at)
from auth.users u
where u.id = p.id;

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.cz_profiles'::regclass
      and conname = 'cz_profiles_bio_length_check'
  ) then
    alter table public.cz_profiles
      add constraint cz_profiles_bio_length_check check (char_length(bio) <= 240);
  end if;
  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.cz_profiles'::regclass
      and conname = 'cz_profiles_location_length_check'
  ) then
    alter table public.cz_profiles
      add constraint cz_profiles_location_length_check check (char_length(location) <= 60);
  end if;
end $$;

comment on column public.cz_profiles.bio is
  'Player-written public profile bio, limited to 240 characters.';
comment on column public.cz_profiles.location is
  'Optional player-provided location, limited to 60 characters.';
comment on column public.cz_profiles.created_at is
  'Profile creation date, backfilled from the associated auth account.';
