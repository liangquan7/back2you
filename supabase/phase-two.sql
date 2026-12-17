-- Apply once after phase-one.sql. All callers are authenticated by the server.
begin;
create table public.b2y_sessions (
  digest text primary key, scope text not null check (scope in ('admin','inbox')),
  email text not null, expires_at timestamptz not null
);
create table public.b2y_reviews (
  id uuid primary key default gen_random_uuid(),
  item_id uuid not null references public.b2y_items on delete cascade,
  title text not null, outcome text not null check (outcome in ('uphold','reopen')),
  note text not null, reviewer text not null, decided_at timestamptz not null default now()
);
create table public.b2y_restrictions (
  id uuid primary key default gen_random_uuid(),
  email text not null, reviewer text not null, reason text not null,
  expires_at timestamptz not null, lifted_by text
);
create index b2y_blocks on public.b2y_restrictions(email,expires_at);
create table public.b2y_threads (
  id uuid primary key default gen_random_uuid(),
  item_id uuid not null references public.b2y_items on delete cascade,
  sender text not null, retriever text not null check (sender <> retriever),
  unique(item_id,sender)
);
create index b2y_participants on public.b2y_threads(sender);
create index b2y_recipients on public.b2y_threads(retriever);
create table public.b2y_messages (
  id uuid primary key default gen_random_uuid(),
  thread_id uuid not null references public.b2y_threads on delete cascade,
  from_sender boolean not null,
  body text not null check (length(trim(body)) between 1 and 1000),
  sent_at timestamptz not null default clock_timestamp()
);
create index b2y_conversation on public.b2y_messages(thread_id,sent_at);

alter table public.b2y_sessions enable row level security;
alter table public.b2y_reviews enable row level security;
alter table public.b2y_restrictions enable row level security;
alter table public.b2y_threads enable row level security;
alter table public.b2y_messages enable row level security;
revoke all on public.b2y_sessions,public.b2y_reviews,public.b2y_restrictions,
  public.b2y_threads,public.b2y_messages from public, anon, authenticated;
grant select,insert,update,delete on public.b2y_sessions,public.b2y_reviews,
  public.b2y_restrictions,public.b2y_threads,public.b2y_messages to service_role;

create function public.b2y_check_claim() returns trigger language plpgsql
set search_path = '' as $$
begin
  if exists (select from public.b2y_restrictions where email=new.retriever_email
    and expires_at>now() and lifted_by is null) then
    raise exception 'Restricted' using errcode='B2001';
  end if;
  return new;
end $$;
create trigger b2y_check_claim before update on public.b2y_items
  for each row when (old.status='Available' and new.status='Retrieved')
  execute function public.b2y_check_claim();

-- Compare the reviewed report version under the row lock. Never extend the listing.
create function public.b2y_resolve(p_id uuid, p_report timestamptz, p_reviewer text,
  p_outcome text, p_note text, p_days integer) returns boolean language plpgsql
set search_path = '' as $$
declare listing public.b2y_items;
begin
  select * into listing from public.b2y_items where id=p_id and status='Disputed'
    and disputed_at=p_report for update;
  if not found then return false; end if;
  if length(trim(p_note)) not between 1 and 500 or p_days not in (0,1,7,30)
    or (p_days>0 and p_outcome <> 'reopen') then raise exception 'Invalid decision'; end if;
  insert into public.b2y_reviews(item_id,title,outcome,note,reviewer)
    values(p_id,listing.title,p_outcome,p_note,p_reviewer);
  if p_days>0 then
    insert into public.b2y_restrictions(email,reviewer,reason,expires_at)
      values(listing.retriever_email,p_reviewer,p_note,now()+make_interval(days=>p_days));
  end if;
  if p_outcome='reopen' then
    delete from public.b2y_threads where item_id=p_id;
    update public.b2y_items set status='Available', retrieved_at=null,
      masked_name=null, masked_number=null, retriever_email=null, retriever_name=null,
      retriever_number=null, proof_description=null, proof_path=null,
      disputed_at=null, reporter_email=null, dispute_reason=null, dispute_path=null
      where id=p_id;
  else
    update public.b2y_items set status='Retrieved', disputed_at=null,
      reporter_email=null, dispute_reason=null, dispute_path=null where id=p_id;
  end if;
  -- Queue evidence no longer needed for the active record.
  update public.b2y_media set item_id=null,purge_at=now() where item_id=p_id and
    (path=listing.dispute_path or (p_outcome='reopen' and path=listing.proof_path));
  return true;
end $$;

-- One anonymous conversation per sender and retrieval. Resolve the recipient here.
create function public.b2y_send(p_actor text, p_item uuid, p_retrieved timestamptz,
  p_thread uuid, p_body text) returns uuid language plpgsql set search_path = '' as $$
declare listing public.b2y_items; conversation public.b2y_threads;
begin
  if exists (select from public.b2y_restrictions where email=p_actor and
    expires_at>now() and lifted_by is null) then
    raise exception 'Restricted' using errcode='B2001';
  end if;
  if p_thread is not null then
    select item_id into p_item from public.b2y_threads
      where id=p_thread and p_actor in (sender,retriever);
  end if;
  select * into listing from public.b2y_items where id=p_item and expires_at>now()
    and status in ('Retrieved','Disputed') for update;
  if not found then return null; end if;
  if p_thread is null then
    if listing.retriever_email=p_actor or listing.retrieved_at is distinct from p_retrieved
      then return null; end if;
    insert into public.b2y_threads(item_id,sender,retriever)
      values(p_item,p_actor,listing.retriever_email) on conflict do nothing;
    select * into conversation from public.b2y_threads where item_id=p_item and sender=p_actor;
  else
    select * into conversation from public.b2y_threads where id=p_thread
      and item_id=p_item and p_actor in (sender,retriever);
  end if;
  if conversation.id is null or conversation.retriever<>listing.retriever_email then return null; end if;
  if (select count(*) from public.b2y_messages where thread_id=conversation.id
    and from_sender=(conversation.sender=p_actor) and sent_at>now()-interval '1 hour') >= 20 then
    raise exception 'Slow down' using errcode='B2002';
  end if;
  insert into public.b2y_messages(thread_id,from_sender,body)
    values(conversation.id,conversation.sender=p_actor,p_body);
  return conversation.id;
end $$;

create function public.b2y_inbox(p_actor text)
returns table(thread_id uuid,item_id uuid,title text,mine boolean,body text,sent_at timestamptz,as_retriever boolean)
language sql stable set search_path = '' as $$
  select t.id,i.id,i.title,m.from_sender=(p_actor=t.sender),m.body,m.sent_at,p_actor=t.retriever
    from public.b2y_threads t join public.b2y_items i on i.id=t.item_id
    join public.b2y_messages m on m.thread_id=t.id
    where p_actor in (t.sender,t.retriever) and i.retriever_email=t.retriever
      and i.expires_at>now()
    order by m.sent_at desc limit 500
$$;

create or replace function public.b2y_expire() returns integer language plpgsql
set search_path = '' as $$
declare removed integer;
begin
  delete from public.b2y_sessions where expires_at<=now();
  delete from public.b2y_restrictions where expires_at<=now();
  delete from public.b2y_threads where item_id in
    (select id from public.b2y_items where expires_at<=now());
  delete from public.b2y_items where expires_at <= now() and status <> 'Disputed';
  get diagnostics removed = row_count;
  return removed;
end $$;
revoke execute on function public.b2y_check_claim(),public.b2y_resolve(uuid,timestamptz,text,text,text,integer),
  public.b2y_send(text,uuid,timestamptz,uuid,text), public.b2y_inbox(text) from public,anon,authenticated;
grant execute on function public.b2y_resolve(uuid,timestamptz,text,text,text,integer),
  public.b2y_send(text,uuid,timestamptz,uuid,text), public.b2y_inbox(text) to service_role;
commit;
