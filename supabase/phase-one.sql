-- Fresh install. Independent of the legacy lost_items table and media bucket.
begin;
create table public.b2y_items (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default (now() + interval '720 hours'),
  title text not null, location text not null, note text not null default '',
  category text not null, photo_path uuid, video_path uuid,
  status text not null default 'Available' check (status in ('Available','Retrieved','Disputed')),
  masked_name text, masked_number text, retrieved_at timestamptz,
  retriever_email text, retriever_name text, retriever_number text,
  proof_description text, proof_path uuid,
  disputed_at timestamptz, reporter_email text, dispute_reason text, dispute_path uuid,
  check (status = 'Available' or (retrieved_at is not null and retriever_email is not null)),
  check (status <> 'Disputed' or (disputed_at is not null and reporter_email is not null))
);
create index b2y_expiry on public.b2y_items(expires_at);
create table public.b2y_media (
  path uuid primary key,
  bucket text not null check (bucket in ('b2y-photos','b2y-video','b2y-proof')),
  item_id uuid references public.b2y_items(id),
  -- Signed uploads last two hours. Sweep abandoned reservations later.
  purge_at timestamptz default (now() + interval '3 hours'),
  check ((item_id is null) = (purge_at is not null))
);
create index b2y_jobs on public.b2y_media (bucket, purge_at);
create index b2y_item_files on public.b2y_media (item_id);

alter table public.b2y_items enable row level security;
alter table public.b2y_media enable row level security;
revoke all on public.b2y_items, public.b2y_media from public, anon, authenticated;
grant select, insert, update, delete on public.b2y_items, public.b2y_media to service_role;

-- Link each reservation once, atomically with the form write.
create function public.b2y_link() returns trigger language plpgsql
set search_path = '' as $$
declare asset record;
begin
  for asset in
    select * from (values
      (new.photo_path, 'b2y-photos'), (new.video_path, 'b2y-video'),
      (new.proof_path, 'b2y-proof'), (new.dispute_path, 'b2y-proof')
    ) as assets(path, bucket) where path is not null
  loop
    if tg_op = 'UPDATE' and asset.path in (old.photo_path, old.video_path, old.proof_path, old.dispute_path)
      then continue;
    end if;
    update public.b2y_media set item_id = new.id, purge_at = null
      where path = asset.path and bucket = asset.bucket and item_id is null
        and purge_at > clock_timestamp() + interval '15 minutes';
    if not found then raise exception 'Upload unavailable'; end if;
  end loop;
  return new;
end $$;
create trigger b2y_link after insert or update on public.b2y_items
  for each row execute function public.b2y_link();

create function public.b2y_unlink() returns trigger language plpgsql
set search_path = '' as $$
begin
  update public.b2y_media set item_id = null, purge_at = now() where item_id = old.id;
  return old;
end $$;
create trigger b2y_unlink before delete on public.b2y_items
  for each row execute function public.b2y_unlink();

create function public.b2y_expire() returns integer language plpgsql
set search_path = '' as $$
declare removed integer;
begin
  delete from public.b2y_items where expires_at <= now() and status <> 'Disputed';
  get diagnostics removed = row_count;
  return removed;
end $$;
revoke execute on function public.b2y_link(), public.b2y_unlink(), public.b2y_expire()
  from public, anon, authenticated;
grant execute on function public.b2y_expire() to service_role;

insert into storage.buckets(id, name, public, file_size_limit, allowed_mime_types) values
  ('b2y-photos','b2y-photos',true,4000000,array['image/jpeg','image/png','image/webp']),
  ('b2y-proof','b2y-proof',false,4000000,array['image/jpeg','image/png','image/webp']),
  ('b2y-video','b2y-video',false,20000000,array['video/mp4','video/webm','video/quicktime']);

-- A broad policy already on storage.objects must not make proofs readable.
create policy b2y_restricted_objects on storage.objects as restrictive for all to anon, authenticated
  using (bucket_id not in ('b2y-photos','b2y-proof','b2y-video'))
  with check (bucket_id not in ('b2y-photos','b2y-proof','b2y-video'));
commit;
