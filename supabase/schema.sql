-- Run Atlas database. Paste all of this into Supabase → SQL Editor → Run. Safe to run once on a new project.

-- People
create table profiles (
  id uuid primary key references auth.users on delete cascade,
  handle text unique not null check (handle ~ '^[a-z0-9_]{3,20}$'),
  name text, avatar_url text, created_at timestamptz default now()
);

-- Friend requests: pending until the other person accepts
create table friendships (
  requester uuid references profiles on delete cascade,
  addressee uuid references profiles on delete cascade,
  status text not null default 'pending' check (status in ('pending','accepted')),
  created_at timestamptz default now(),
  primary key (requester, addressee), check (requester <> addressee)
);

-- Runs: the app's whole run record lives in "data"; a few fields are copied out for sorting and matching
create table runs (
  id text primary key,
  user_id uuid not null references profiles on delete cascade,
  data jsonb not null,
  run_date date, distance_km numeric,
  created_at timestamptz default now(), updated_at timestamptz default now()
);
create index runs_user on runs (user_id, created_at);

-- Friends tagged on a run, and the friend's own matching run once linked
create table run_participants (
  run_id text references runs on delete cascade,
  user_id uuid references profiles on delete cascade,
  linked_run_id text references runs on delete set null,
  status text not null default 'tagged' check (status in ('tagged','accepted','declined')),
  primary key (run_id, user_id)
);

-- Screenshot reads per person per day (only the server function touches this)
create table ai_usage (user_id uuid references profiles on delete cascade, day date, count int default 0, primary key (user_id, day));

create function are_friends(a uuid, b uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from friendships where status = 'accepted'
    and ((requester = a and addressee = b) or (requester = b and addressee = a)));
$$;

-- Adds one to today's count and says whether the person is still under the limit
create function bump_ai_usage(uid uuid, max_per_day int) returns boolean
language plpgsql security definer set search_path = public as $$
declare c int;
begin
  insert into ai_usage (user_id, day, count) values (uid, current_date, 1)
  on conflict (user_id, day) do update set count = ai_usage.count + 1
  returning count into c;
  return c <= max_per_day;
end $$;
revoke execute on function bump_ai_usage(uuid, int) from public, anon, authenticated;

alter table profiles enable row level security;
alter table friendships enable row level security;
alter table runs enable row level security;
alter table run_participants enable row level security;
alter table ai_usage enable row level security;

create policy "find people by handle" on profiles for select to authenticated using (true);
create policy "own profile"  on profiles for insert to authenticated with check (id = auth.uid());
create policy "edit profile" on profiles for update to authenticated using (id = auth.uid());

create policy "see my friendships" on friendships for select to authenticated using (auth.uid() in (requester, addressee));
create policy "send request"       on friendships for insert to authenticated with check (requester = auth.uid() and status = 'pending');
create policy "accept request"     on friendships for update to authenticated using (addressee = auth.uid());
create policy "remove friendship"  on friendships for delete to authenticated using (auth.uid() in (requester, addressee));

create policy "my runs and friends' runs" on runs for select to authenticated using (user_id = auth.uid() or are_friends(user_id, auth.uid()));
create policy "add my runs"    on runs for insert to authenticated with check (user_id = auth.uid());
create policy "edit my runs"   on runs for update to authenticated using (user_id = auth.uid());
create policy "delete my runs" on runs for delete to authenticated using (user_id = auth.uid());

create policy "see tags on my runs or of me" on run_participants for select to authenticated using (
  user_id = auth.uid() or exists (select 1 from runs where runs.id = run_id and runs.user_id = auth.uid()));
create policy "tag friends on my runs" on run_participants for insert to authenticated with check (
  exists (select 1 from runs where runs.id = run_id and runs.user_id = auth.uid()) and are_friends(user_id, auth.uid()));
create policy "answer my tag" on run_participants for update to authenticated using (user_id = auth.uid());
create policy "untag" on run_participants for delete to authenticated using (
  user_id = auth.uid() or exists (select 1 from runs where runs.id = run_id and runs.user_id = auth.uid()));

-- Private screenshot storage: each person's files sit in a folder named after their user id
insert into storage.buckets (id, name, public) values ('screenshots', 'screenshots', false) on conflict do nothing;
create policy "upload own" on storage.objects for insert to authenticated
  with check (bucket_id = 'screenshots' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "replace own" on storage.objects for update to authenticated
  using (bucket_id = 'screenshots' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "read own or friends" on storage.objects for select to authenticated
  using (bucket_id = 'screenshots' and ((storage.foldername(name))[1] = auth.uid()::text
    or are_friends(((storage.foldername(name))[1])::uuid, auth.uid())));
create policy "delete own" on storage.objects for delete to authenticated
  using (bucket_id = 'screenshots' and (storage.foldername(name))[1] = auth.uid()::text);

-- Access for signed-in people (the privacy rules above still decide which rows they see)
grant select, insert, update, delete on profiles, friendships, runs, run_participants to authenticated;
grant execute on function are_friends(uuid, uuid) to authenticated;
-- Only the server function counts screenshot reads
grant all on ai_usage to service_role;
grant execute on function bump_ai_usage(uuid, int) to service_role;
