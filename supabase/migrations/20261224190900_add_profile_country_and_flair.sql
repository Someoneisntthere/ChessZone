alter table public.cz_profiles
  add column if not exists country_code text not null default '',
  add column if not exists flair_code text not null default 'none';

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.cz_profiles'::regclass
      and conname = 'cz_profiles_country_code_check'
  ) then
    alter table public.cz_profiles
      add constraint cz_profiles_country_code_check
      check (country_code = '' or country_code ~ '^[A-Z]{2}$');
  end if;
  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.cz_profiles'::regclass
      and conname = 'cz_profiles_flair_code_check'
  ) then
    alter table public.cz_profiles
      add constraint cz_profiles_flair_code_check
      check (flair_code in ('none','pawn','knight','queen','crown','star','fire','lightning','trophy','globe','rocket','heart','coffee','dragon'));
  end if;
end $$;
