begin;
-- Taskly writes subscription and AI quota through its server only.
revoke update on table public.profiles from public, anon, authenticated;
revoke update (subscription) on table public.profiles from public, anon, authenticated;
grant update (name, picture, planner_meta) on table public.profiles to authenticated;

do $$
begin
  if has_column_privilege('authenticated', 'public.profiles', 'subscription', 'UPDATE')
    or has_column_privilege('anon', 'public.profiles', 'subscription', 'UPDATE')
    or not has_column_privilege('service_role', 'public.profiles', 'subscription', 'UPDATE')
  then
    raise exception 'Unexpected subscription privileges';
  end if;
end $$;
commit;
select has_column_privilege('authenticated', 'public.profiles', 'subscription', 'UPDATE') as client_update,
       has_column_privilege('service_role', 'public.profiles', 'subscription', 'UPDATE') as server_update;
