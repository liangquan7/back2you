-- Apply during cutover, with old clients offline. Requires bigint epoch ms and JSONB claims.
begin;
alter table public.lost_items add column if not exists media_paths text[];
alter table public.lost_items enable row level security;
revoke all on public.lost_items from public, anon, authenticated;
grant select, insert, update, delete on public.lost_items to service_role;
update public.lost_items set status='Claimed'
where status='Active' and jsonb_array_length(claims)>0;
do $$
begin
  if has_any_column_privilege('anon','public.lost_items','SELECT,INSERT,UPDATE')
     or has_any_column_privilege('authenticated','public.lost_items','SELECT,INSERT,UPDATE')
  then raise exception 'Remove remaining client column grants before cutover';
  end if;
end $$;
commit;
