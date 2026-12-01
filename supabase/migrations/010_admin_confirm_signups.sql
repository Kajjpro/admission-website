-- 010: while sign-up emails are unreliable, admins can see who is waiting to confirm their
-- email and confirm them by hand (after checking who they are), and get a bell notification
-- when someone new signs up.

create or replace function public.admin_unconfirmed_users()
returns table (id uuid, email text, full_name text, created_at timestamptz, confirmation_sent_at timestamptz)
language plpgsql stable security definer set search_path = public, auth as $$
#variable_conflict use_column
begin
  if not public.is_admin() then return; end if;
  return query
  select u.id, u.email::text, p.full_name, u.created_at, u.confirmation_sent_at
  from auth.users u left join public.profiles p on p.id = u.id
  where u.email_confirmed_at is null
  order by u.created_at desc;
end $$;

create or replace function public.admin_confirm_user(target uuid)
returns boolean language plpgsql security definer set search_path = public, auth as $$
begin
  if not public.is_admin() then raise exception 'Only admins can confirm accounts'; end if;
  update auth.users set email_confirmed_at = now() where id = target and email_confirmed_at is null;
  return found;
end $$;

revoke execute on function public.admin_unconfirmed_users(), public.admin_confirm_user(uuid) from public, anon;
grant execute on function public.admin_unconfirmed_users(), public.admin_confirm_user(uuid) to authenticated;

create or replace function public.notify_signup()
returns trigger language plpgsql security definer set search_path = public as $$
declare admin_id uuid;
begin
  for admin_id in select id from public.profiles where role = 'admin' and id <> new.id loop
    perform public.notify(admin_id, null, 'signup',
      coalesce(nullif(new.full_name, ''), split_part(new.email, '@', 1)) || ' signed up', new.email, '/admin/health');
  end loop;
  return new;
end $$;
create trigger notify_signup after insert on public.profiles for each row execute function public.notify_signup();
