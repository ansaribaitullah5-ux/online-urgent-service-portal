-- Run this once in Supabase SQL Editor for this project.
-- Customer documents are private; only allowlisted authenticated operators can read them.
create schema if not exists private;
revoke all on schema private from public;
grant usage on schema private to anon, authenticated;

create table if not exists private.operators (
  user_id uuid primary key references auth.users(id) on delete cascade,
  created_at timestamptz not null default now()
);
revoke all on private.operators from public, anon, authenticated;

create table if not exists public.requests (
  id uuid primary key,
  name text not null check (char_length(name) between 1 and 120),
  mobile text not null check (mobile ~ '^[0-9]{10}$'),
  email text check (email is null or char_length(email) <= 254),
  service text not null check (char_length(service) between 1 and 200),
  note text check (note is null or char_length(note) <= 2000),
  urgent boolean not null default false,
  status text not null default 'Pending' check (status in ('Pending','In Progress','Completed')),
  created_at timestamptz not null default now()
);
create index if not exists requests_created_at_idx on public.requests (created_at desc);
create index if not exists requests_mobile_idx on public.requests (mobile);
alter table public.requests enable row level security;
revoke all on public.requests from public, anon, authenticated;
grant insert (id, name, mobile, email, service, note, urgent) on public.requests to anon;
grant select (id, name, mobile, email, service, note, urgent, status, created_at) on public.requests to authenticated;
grant update (status) on public.requests to authenticated;

create or replace function private.is_operator()
returns boolean
language sql stable security definer
set search_path = ''
as $$
  select exists (select 1 from private.operators o where o.user_id = (select auth.uid()));
$$;
revoke all on function private.is_operator() from public;
grant execute on function private.is_operator() to authenticated;

create policy "Customers may submit pending requests"
on public.requests for insert to anon
with check (status = 'Pending' and urgent = false);
create policy "Operators may read requests"
on public.requests for select to authenticated
using (private.is_operator());
create policy "Operators may update request status"
on public.requests for update to authenticated
using (private.is_operator()) with check (private.is_operator());

create or replace function public.lookup_request_status(p_id uuid, p_mobile text)
returns table(status text, created_at timestamptz)
language sql stable security definer
set search_path = ''
as $$
  select r.status, r.created_at
  from public.requests r
  where r.id = p_id and r.mobile = p_mobile
  limit 1;
$$;
revoke all on function public.lookup_request_status(uuid, text) from public;
grant execute on function public.lookup_request_status(uuid, text) to anon, authenticated;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('customer-documents', 'customer-documents', false, 2621440,
  array['image/jpeg','image/png','application/pdf','application/msword','application/vnd.openxmlformats-officedocument.wordprocessingml.document'])
on conflict (id) do update set public = false, file_size_limit = 2621440,
  allowed_mime_types = excluded.allowed_mime_types;

create or replace function private.request_exists(p_id text)
returns boolean
language sql stable security definer
set search_path = ''
as $$
  select exists (select 1 from public.requests r where r.id::text = p_id);
$$;
revoke all on function private.request_exists(text) from public;
grant execute on function private.request_exists(text) to anon, authenticated;

create policy "Customers may upload to their request folder"
on storage.objects for insert to anon
with check (
  bucket_id = 'customer-documents'
  and coalesce((storage.foldername(name))[1], '') ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
  and private.request_exists((storage.foldername(name))[1])
);
create policy "Operators may list and download private documents"
on storage.objects for select to authenticated
using (bucket_id = 'customer-documents' and private.is_operator());
