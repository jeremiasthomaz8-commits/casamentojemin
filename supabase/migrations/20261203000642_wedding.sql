create schema if not exists private;
revoke all on schema private from public, anon, authenticated;
grant usage on schema private to authenticated;

create table public.admin_users (
  auth_user_id uuid primary key references auth.users(id) on delete cascade,
  full_name text not null,
  role text not null unique check (role in ('bride','groom')),
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);
create function private.is_wedding_admin() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.admin_users a join auth.sessions s on s.user_id=a.auth_user_id
    where a.auth_user_id=auth.uid() and a.is_active
      and s.id::text=auth.jwt()->>'session_id' and (s.not_after is null or s.not_after > now())
      and (auth.jwt()->>'aal'='aal2' or not exists (
        select 1 from auth.mfa_factors f where f.user_id=a.auth_user_id and f.status='verified'
      ))
  )
$$;
revoke all on function private.is_wedding_admin() from public;
grant execute on function private.is_wedding_admin() to authenticated;

create table public.wedding_settings (
  id integer primary key default 1 check (id=1),
  groom_name text not null default 'Jeremias',
  bride_name text not null default 'Yasmin',
  wedding_date date not null default '2027-03-20',
  ceremony_time time,
  timezone text not null default 'America/Sao_Paulo' check (timezone='America/Sao_Paulo'),
  venue_name text not null default 'Gaúcho Grill e Pizza',
  city text not null default 'Jundiaí — SP',
  venue_address text,
  maps_url text,
  rsvp_deadline timestamptz,
  rsvp_enabled boolean not null default true,
  gifts_enabled boolean not null default true,
  dress_code text,
  parking text,
  additional_information text,
  retention_days integer not null default 180 check (retention_days between 30 and 730),
  visual jsonb not null default '{}',
  updated_at timestamptz not null default now()
);
insert into public.wedding_settings default values;

create table public.payment_settings (
  id integer primary key default 1 check (id=1),
  pix_key text,
  pix_key_type text check (pix_key_type in ('random','email','phone','cpf','cnpj')),
  beneficiary_name text,
  beneficiary_city text,
  payment_enabled boolean not null default false,
  payment_instructions text,
  reservation_minutes integer not null default 30 check (reservation_minutes between 5 and 1440),
  updated_at timestamptz not null default now(),
  check (not payment_enabled or (
    nullif(pix_key,'') is not null and pix_key_type is not null
    and nullif(beneficiary_name,'') is not null and nullif(beneficiary_city,'') is not null
  ))
);
insert into public.payment_settings default values;

create table public.rsvp_groups (
  id uuid primary key default gen_random_uuid(),
  responsible_name text not null,
  match_name text,
  phone text,
  email text,
  attendance_status text not null check (attendance_status in ('yes','no','unreported')),
  guest_message text,
  admin_notes text,
  duplicate_review_status text not null default 'clear' check (duplicate_review_status in ('clear','review','reviewed')),
  archived_at timestamptz,
  anonymized_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index rsvp_phone_idx on public.rsvp_groups(phone) where archived_at is null;
create index rsvp_name_idx on public.rsvp_groups(match_name) where archived_at is null;

create table public.rsvp_members (
  id uuid primary key default gen_random_uuid(),
  rsvp_group_id uuid not null references public.rsvp_groups(id) on delete cascade,
  full_name text not null,
  age_group text check (age_group in ('adult','child')),
  attendance_status text not null check (attendance_status in ('yes','no')),
  is_responsible boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index rsvp_members_group_idx on public.rsvp_members(rsvp_group_id);
create unique index one_responsible_idx on public.rsvp_members(rsvp_group_id) where is_responsible;

create table public.guest_sessions (
  id uuid primary key default gen_random_uuid(),
  rsvp_group_id uuid not null references public.rsvp_groups(id) on delete cascade,
  token_hash text not null unique check (token_hash ~ '^[a-f0-9]{64}$'),
  idempotency_key uuid not null unique,
  expires_at timestamptz not null,
  revoked_at timestamptz,
  created_at timestamptz not null default now()
);

create table public.gift_categories (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  slug text not null unique,
  display_order integer not null default 0,
  is_active boolean not null default true
);
create table public.gifts (
  id uuid primary key default gen_random_uuid(),
  category_id uuid not null references public.gift_categories(id),
  name text not null,
  slug text not null unique,
  description text not null default '',
  image_url text,
  price_cents integer not null check (price_cents between 1 and 10000000),
  initial_quantity integer not null check (initial_quantity between 0 and 10000),
  is_active boolean not null default true,
  display_order integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index gift_category_idx on public.gifts(category_id,display_order);

create table public.gift_orders (
  id uuid primary key default gen_random_uuid(),
  order_reference text not null unique default ('JY'||upper(substr(replace(gen_random_uuid()::text,'-',''),1,20))),
  rsvp_group_id uuid not null references public.rsvp_groups(id),
  contributor_message text,
  admin_notes text,
  total_cents integer not null check (total_cents > 0),
  payment_status text not null default 'awaiting' check (payment_status in
    ('awaiting','awaiting_receipt','review','partial','mismatch','reconciled','paid','unidentified','canceled','expired')),
  expires_at timestamptz,
  idempotency_key uuid not null,
  pix_snapshot jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (rsvp_group_id,idempotency_key)
);
create index order_status_idx on public.gift_orders(payment_status,expires_at);
create table public.gift_order_items (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.gift_orders(id),
  gift_id uuid not null references public.gifts(id),
  gift_name_snapshot text not null,
  unit_price_cents integer not null check (unit_price_cents > 0),
  quantity integer not null check (quantity between 1 and 99),
  subtotal_cents integer generated always as (unit_price_cents * quantity) stored,
  unique (order_id,gift_id)
);
create table public.inventory_reservations (
  order_id uuid not null references public.gift_orders(id),
  gift_id uuid not null references public.gifts(id),
  quantity integer not null check (quantity between 1 and 99),
  status text not null default 'active' check (status in ('active','held','fulfilled','released')),
  expires_at timestamptz not null,
  created_at timestamptz not null default now(),
  primary key (order_id,gift_id)
);
create index reservation_stock_idx on public.inventory_reservations(gift_id,status,expires_at);

create table public.payments (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.gift_orders(id),
  payment_status text not null check (payment_status in ('claim','verified')),
  claimed_amount_cents integer check (claimed_amount_cents > 0),
  verified_amount_cents integer check (verified_amount_cents > 0),
  bank_transaction_reference text,
  receipt_storage_path text,
  receipt_hash text unique,
  submitted_at timestamptz not null default now(),
  confirmed_at timestamptz,
  confirmed_by uuid references public.admin_users(auth_user_id) on delete set null,
  admin_notes text,
  check (payment_status <> 'verified' or
    (verified_amount_cents is not null and bank_transaction_reference is not null and confirmed_at is not null))
);
create unique index payment_bank_reference_idx on public.payments(lower(bank_transaction_reference)) where payment_status='verified';
create unique index order_one_claim_idx on public.payments(order_id) where payment_status='claim';
create index payments_order_idx on public.payments(order_id);
create table public.receipt_files (
  receipt_hash text primary key,
  order_id uuid not null references public.gift_orders(id),
  storage_path text not null unique,
  created_at timestamptz not null default now(),
  purged_at timestamptz
);
create index receipt_files_order_idx on public.receipt_files(order_id);

create table public.gallery_images (
  id uuid primary key default gen_random_uuid(),
  image_url text not null,
  alt_text text not null,
  caption text,
  display_order integer not null default 0,
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);
create table public.audit_logs (
  id uuid primary key default gen_random_uuid(),
  admin_user_id uuid references public.admin_users(auth_user_id) on delete set null,
  action text not null,
  entity_type text not null,
  entity_id uuid,
  safe_change_summary text,
  created_at timestamptz not null default now()
);
create index audit_entity_idx on public.audit_logs(entity_id,created_at desc);
create table public.request_limits (
  scope text not null,
  window_start timestamptz not null,
  hits integer not null default 1,
  primary key(scope,window_start)
);

do $$
declare name text;
begin
  foreach name in array array['admin_users','wedding_settings','payment_settings','rsvp_groups','rsvp_members','guest_sessions',
    'gift_categories','gifts','gift_orders','gift_order_items','inventory_reservations','payments','receipt_files','gallery_images','audit_logs','request_limits']
  loop
    execute format('alter table public.%I enable row level security',name);
    execute format('revoke all on table public.%I from public, anon, authenticated',name);
    execute format('grant select,insert,update,delete on table public.%I to service_role',name);
    if name not in ('guest_sessions','request_limits','receipt_files') then
      execute format('grant select on table public.%I to authenticated',name);
      execute format('create policy wedding_admin_read on public.%I for select to authenticated using ((select private.is_wedding_admin()))',name);
    end if;
  end loop;
end $$;

insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values ('wedding-media','wedding-media',true,8388608,array['image/jpeg','image/png','image/webp']),
       ('wedding-receipts','wedding-receipts',false,5242880,array['image/jpeg','image/png','application/pdf'])
on conflict(id) do nothing;

create function public.wedding_limit(p_scope text,p_limit integer) returns boolean
language sql set search_path='' as $$
  insert into public.request_limits(scope,window_start) values (p_scope,date_trunc('hour',now()))
    on conflict(scope,window_start) do update set hits=public.request_limits.hits+1
    returning hits<=p_limit
$$;
create function public.wedding_stock(p_gift uuid,p_exclude uuid default null) returns integer
language sql stable set search_path='' as $$
  select greatest(0,g.initial_quantity-coalesce((
    select sum(r.quantity)::integer from public.inventory_reservations r where r.gift_id=g.id
      and r.order_id is distinct from p_exclude
      and (r.status in ('held','fulfilled') or (r.status='active' and r.expires_at>now()))
  ),0)) from public.gifts g where g.id=p_gift
$$;
create function public.wedding_catalog() returns jsonb
language sql stable set search_path='' as $$
  select coalesce(jsonb_agg(to_jsonb(c) || jsonb_build_object('gifts',coalesce((
    select jsonb_agg(jsonb_build_object('id',g.id,'slug',g.slug,'name',g.name,'description',g.description,
      'image_url',g.image_url,'price_cents',g.price_cents,'available',public.wedding_stock(g.id)>0)
      order by g.display_order,g.name) from public.gifts g where g.category_id=c.id and g.is_active
  ),'[]'::jsonb)) order by c.display_order,c.name),'[]'::jsonb) from public.gift_categories c where c.is_active
$$;
create function public.wedding_expire() returns void
language plpgsql set search_path='' as $$
begin
  perform pg_advisory_xact_lock(67402381);
  update public.inventory_reservations set status='released' where status='active' and expires_at<=now();
  update public.gift_orders set payment_status='expired',updated_at=now()
   where payment_status in ('awaiting','awaiting_receipt') and expires_at<=now();
end $$;
create function private.require_admin(p_actor uuid) returns void
language plpgsql stable set search_path='' as $$
begin
  if not exists(select 1 from public.admin_users where auth_user_id=p_actor and is_active) then
    raise exception 'forbidden';
  end if;
end $$;
grant usage on schema private to service_role;
revoke all on function private.require_admin(uuid) from public, anon, authenticated;
grant execute on function private.require_admin(uuid) to service_role;

create function public.wedding_save_group(p_data jsonb,p_key uuid,p_hash text,p_actor uuid default null,p_group uuid default null)
returns uuid language plpgsql set search_path='' as $$
declare
  s public.wedding_settings%rowtype;
  group_id uuid;
  existing_hash text;
  group_name text := p_data->>'responsible_name';
  group_match text := p_data->>'match_name';
  group_phone text := nullif(p_data->>'phone','');
  attendance text := p_data->>'attendance_status';
  matched boolean;
  member jsonb;
begin
  perform pg_advisory_xact_lock(67402382);
  if p_actor is null then
    if p_group is not null then raise exception 'forbidden'; end if;
    select rsvp_group_id,token_hash into group_id,existing_hash from public.guest_sessions where idempotency_key=p_key;
    if found then
      if existing_hash<>p_hash or not exists(select 1 from public.guest_sessions
        where idempotency_key=p_key and revoked_at is null and expires_at>now()) then raise exception 'forbidden'; end if;
      return group_id;
    end if;
    select * into s from public.wedding_settings where id=1;
    if attendance<>'unreported' and (not s.rsvp_enabled or coalesce(s.rsvp_deadline<now(),false)) then
      raise exception 'rsvp_closed';
    end if;
  else
    perform private.require_admin(p_actor);
  end if;
  select exists(select 1 from public.rsvp_groups g where g.id is distinct from p_group and g.archived_at is null and
    (g.phone=group_phone or g.match_name=group_match or
      (length(group_match)>10 and (g.match_name like group_match||' %' or group_match like g.match_name||' %'))))
    into matched;
  if p_group is null then
    insert into public.rsvp_groups(responsible_name,match_name,phone,email,attendance_status,guest_message,duplicate_review_status,admin_notes)
    values(group_name,group_match,group_phone,nullif(p_data->>'email',''),attendance,nullif(p_data->>'guest_message',''),
       case when matched then 'review' else 'clear' end,
       case when p_actor is not null then nullif(p_data->>'admin_notes','') end)
    returning id into group_id;
  else
    update public.rsvp_groups set responsible_name=group_name,match_name=group_match,phone=group_phone,email=nullif(p_data->>'email',''),
      attendance_status=attendance,guest_message=nullif(p_data->>'guest_message',''),admin_notes=nullif(p_data->>'admin_notes',''),
      duplicate_review_status=coalesce(p_data->>'duplicate_review_status',case when matched then 'review' else duplicate_review_status end),
      archived_at=case when (p_data->>'archived')::boolean then coalesce(archived_at,now()) else null end,updated_at=now()
    where id=p_group and anonymized_at is null returning id into group_id;
    if not found then raise exception 'not_found'; end if;
    delete from public.rsvp_members where rsvp_group_id=group_id;
  end if;
  if attendance in ('yes','no') then
    insert into public.rsvp_members(rsvp_group_id,full_name,attendance_status,is_responsible) values(group_id,group_name,attendance,true);
  end if;
  for member in select value from jsonb_array_elements(coalesce(p_data->'members','[]')) loop
    insert into public.rsvp_members(rsvp_group_id,full_name,age_group,attendance_status)
    values(group_id,member->>'full_name',nullif(member->>'age_group',''),member->>'attendance_status');
  end loop;
  if p_actor is null then
    insert into public.guest_sessions(rsvp_group_id,token_hash,idempotency_key,expires_at)
    values(group_id,p_hash,p_key,greatest(now()+interval '30 days',(s.wedding_date+s.retention_days)::timestamp at time zone s.timezone));
  else
    insert into public.audit_logs(admin_user_id,action,entity_type,entity_id) values
      (p_actor,case when p_group is null then 'guest_created' else 'guest_updated' end,'guest',group_id);
  end if;
  if matched and p_group is null then
    update public.rsvp_groups g set duplicate_review_status='review' where g.id<>group_id and g.archived_at is null and
      (g.phone=group_phone or g.match_name=group_match or
        (length(group_match)>10 and (g.match_name like group_match||' %' or group_match like g.match_name||' %')));
  end if;
  return group_id;
end $$;

create function public.wedding_create_order(p_group uuid,p_key uuid,p_items jsonb,p_message text) returns uuid
language plpgsql set search_path='' as $$
declare
  target uuid;
  gift public.gifts%rowtype;
  payment public.payment_settings%rowtype;
  line record;
  total integer := 0;
  deadline timestamptz;
begin
  perform public.wedding_expire();
  select id into target from public.gift_orders where rsvp_group_id=p_group and idempotency_key=p_key;
  if found then return target; end if;
  if not exists(select 1 from public.rsvp_groups where id=p_group and archived_at is null and anonymized_at is null)
  then raise exception 'forbidden'; end if;
  select * into payment from public.payment_settings where id=1;
  if not payment.payment_enabled or not (select gifts_enabled from public.wedding_settings where id=1)
  then raise exception 'pix_disabled'; end if;
  deadline:=now()+make_interval(mins=>payment.reservation_minutes);
  if jsonb_array_length(p_items) not between 1 and 48 then raise exception 'invalid'; end if;
  for line in select * from jsonb_to_recordset(p_items) as i(id uuid,quantity integer) order by id loop
    select g.* into gift from public.gifts g join public.gift_categories c on c.id=g.category_id
      where g.id=line.id and g.is_active and c.is_active;
    if not found or line.quantity not between 1 and 99 or public.wedding_stock(line.id)<line.quantity then
      raise exception 'unavailable';
    end if;
    total:=total+gift.price_cents*line.quantity;
  end loop;
  insert into public.gift_orders(rsvp_group_id,idempotency_key,contributor_message,total_cents,expires_at,pix_snapshot)
  values(p_group,p_key,nullif(p_message,''),total,deadline,jsonb_build_object('key',payment.pix_key,
    'name',payment.beneficiary_name,'city',payment.beneficiary_city,'instructions',payment.payment_instructions))
  returning id into target;
  insert into public.gift_order_items(order_id,gift_id,gift_name_snapshot,unit_price_cents,quantity)
  select target,g.id,g.name,g.price_cents,i.quantity from jsonb_to_recordset(p_items) as i(id uuid,quantity integer)
    join public.gifts g on g.id=i.id;
  insert into public.inventory_reservations(order_id,gift_id,quantity,expires_at)
  select target,i.id,i.quantity,deadline from jsonb_to_recordset(p_items) as i(id uuid,quantity integer);
  return target;
end $$;

create function public.wedding_claim(p_group uuid,p_order uuid,p_path text,p_hash text) returns text
language plpgsql set search_path='' as $$
declare target public.gift_orders%rowtype; current_claim public.payments%rowtype; previous_order uuid;
begin
  perform public.wedding_expire();
  select * into target from public.gift_orders where id=p_order and rsvp_group_id=p_group
    and pix_snapshot is not null for update;
  if not found then raise exception 'not_found'; end if;
  if target.payment_status in ('paid','reconciled') then return target.payment_status; end if;
  select * into current_claim from public.payments where order_id=p_order and payment_status='claim';
  if current_claim.receipt_hash=p_hash then return target.payment_status; end if;
  if p_hash is not null then
    select order_id into previous_order from public.receipt_files where receipt_hash=p_hash;
    if found and previous_order<>p_order then raise exception 'receipt_duplicate'; end if;
    insert into public.receipt_files(receipt_hash,order_id,storage_path) values(p_hash,p_order,p_path)
      on conflict(receipt_hash) do nothing;
  end if;
  if current_claim.id is null then
    insert into public.payments(order_id,payment_status,claimed_amount_cents,receipt_storage_path,receipt_hash)
    values(p_order,'claim',target.total_cents,p_path,p_hash);
  elsif p_path is not null then
    update public.payments set receipt_storage_path=p_path,receipt_hash=p_hash,submitted_at=now() where id=current_claim.id;
  else
    return target.payment_status;
  end if;
  if p_hash is not null then
    update public.inventory_reservations set status='held' where order_id=p_order and status='active';
  end if;
  update public.gift_orders set payment_status=case
    when target.payment_status in ('partial','mismatch') then target.payment_status
    when p_path is not null or target.payment_status in ('expired','canceled') then 'review'
    else 'awaiting_receipt' end,updated_at=now() where id=p_order
    returning payment_status into target.payment_status;
  return target.payment_status;
end $$;

create function public.wedding_reconcile(p_actor uuid,p_order uuid,p_action text,p_amount integer,p_reference text,p_note text)
returns void language plpgsql set search_path='' as $$
declare
  target public.gift_orders%rowtype;
  paid bigint;
  allocated boolean;
begin
  perform private.require_admin(p_actor);
  perform public.wedding_expire();
  select * into target from public.gift_orders where id=p_order for update;
  if not found then raise exception 'not_found'; end if;
  select coalesce(sum(verified_amount_cents),0) into paid from public.payments
    where order_id=p_order and payment_status='verified';
  if p_action='verify' then
    if target.payment_status in ('paid','reconciled') then
      if exists(select 1 from public.payments where order_id=p_order and lower(bank_transaction_reference)=lower(p_reference)
        and verified_amount_cents=p_amount) then return; end if;
      raise exception 'already_paid';
    end if;
    if p_amount is null or p_amount<=0 or nullif(p_reference,'') is null then raise exception 'invalid'; end if;
    if exists(select 1 from public.payments where lower(bank_transaction_reference)=lower(p_reference)) then
      if not exists(select 1 from public.payments where order_id=p_order and lower(bank_transaction_reference)=lower(p_reference)
        and verified_amount_cents=p_amount and payment_status='verified') then raise exception 'transaction_duplicate'; end if;
      if target.payment_status<>'mismatch' then return; end if;
    else
      insert into public.payments(order_id,payment_status,verified_amount_cents,bank_transaction_reference,confirmed_at,confirmed_by,admin_notes)
      values(p_order,'verified',p_amount,p_reference,now(),p_actor,p_note);
      paid:=paid+p_amount;
    end if;
    select not exists(select 1 from public.inventory_reservations r where r.order_id=p_order
      and public.wedding_stock(r.gift_id,p_order)<r.quantity) into allocated;
    if paid=target.total_cents and allocated then
      update public.inventory_reservations set status='fulfilled' where order_id=p_order;
      update public.gift_orders set payment_status='paid',updated_at=now() where id=p_order;
    else
      update public.inventory_reservations set status='held' where order_id=p_order and status='active';
      update public.gift_orders set payment_status=case when paid<target.total_cents then 'partial' else 'mismatch' end,
        updated_at=now() where id=p_order;
    end if;
  elsif p_action='resolve' then
    if target.payment_status not in ('partial','mismatch') or paid<=0 or nullif(trim(p_note),'') is null
      then raise exception 'invalid'; end if;
    update public.inventory_reservations set status='released' where order_id=p_order and status<>'fulfilled';
    update public.gift_orders set payment_status='reconciled',admin_notes=p_note,updated_at=now() where id=p_order;
  elsif p_action='note' then
    update public.gift_orders set admin_notes=nullif(p_note,''),updated_at=now() where id=p_order;
  elsif p_action in ('receipt','unidentified','cancel') then
    if paid>0 then raise exception 'already_verified'; end if;
    if p_action in ('cancel','unidentified') then
      update public.inventory_reservations set status='released' where order_id=p_order and status<>'fulfilled';
    end if;
    update public.gift_orders set payment_status=case p_action when 'receipt' then 'awaiting_receipt'
      when 'cancel' then 'canceled' else 'unidentified' end,
      admin_notes=coalesce(nullif(p_note,''),admin_notes),updated_at=now() where id=p_order;
  else
    raise exception 'invalid';
  end if;
  insert into public.audit_logs(admin_user_id,action,entity_type,entity_id)
  values(p_actor,p_action,'order',p_order);
end $$;

create function public.wedding_external(p_actor uuid,p_group uuid,p_key uuid,p_amount integer,p_reference text,p_note text)
returns uuid language plpgsql set search_path='' as $$
declare target uuid;
begin
  perform private.require_admin(p_actor);
  perform public.wedding_expire();
  select id into target from public.gift_orders where rsvp_group_id=p_group and idempotency_key=p_key;
  if found then
    if not exists(select 1 from public.payments where order_id=target and lower(bank_transaction_reference)=lower(p_reference)
      and verified_amount_cents=p_amount) then raise exception 'invalid'; end if;
    return target;
  end if;
  insert into public.gift_orders(rsvp_group_id,total_cents,idempotency_key,admin_notes)
  values(p_group,p_amount,p_key,p_note) returning id into target;
  perform public.wedding_reconcile(p_actor,target,'verify',p_amount,p_reference,p_note);
  return target;
end $$;

create function public.wedding_maintenance() returns void language plpgsql set search_path='' as $$
declare cutoff timestamptz;
begin
  perform public.wedding_expire();
  delete from public.request_limits where window_start<now()-interval '2 days';
  delete from public.guest_sessions where expires_at<now() or revoked_at<now()-interval '2 days';
  select (wedding_date+retention_days)::timestamp at time zone timezone into cutoff from public.wedding_settings where id=1;
  if now()>cutoff then
    update public.rsvp_members set full_name='Convidado',updated_at=now() where rsvp_group_id in
      (select id from public.rsvp_groups where anonymized_at is null and created_at<cutoff);
    update public.gift_orders set contributor_message=null,admin_notes=null,pix_snapshot=null where rsvp_group_id in
      (select id from public.rsvp_groups where anonymized_at is null and created_at<cutoff);
    update public.payments set admin_notes=null where order_id in (select o.id from public.gift_orders o join public.rsvp_groups g
       on g.id=o.rsvp_group_id where g.anonymized_at is null and g.created_at<cutoff);
    update public.rsvp_groups set responsible_name='Convidado',phone=null,email=null,guest_message=null,admin_notes=null,
      match_name=null,anonymized_at=now() where anonymized_at is null and created_at<cutoff;
  end if;
end $$;

do $$
declare signature text;
begin
  for signature in select p.oid::regprocedure::text from pg_proc p join pg_namespace n on n.oid=p.pronamespace
    where n.nspname='public' and p.proname like 'wedding\_%' escape '\'
  loop
    execute format('revoke all on function %s from public, anon, authenticated',signature);
    execute format('grant execute on function %s to service_role',signature);
  end loop;
end $$;

do $$
begin
  if exists(select 1 from pg_available_extensions where name='pg_cron') then
    create extension if not exists pg_cron;
    perform cron.schedule('wedding-maintenance','* * * * *','select public.wedding_maintenance()');
  end if;
end $$;

insert into public.gift_categories(name,slug,display_order) values ('Eletroportáteis de cozinha','eletroportateis-de-cozinha',0);

insert into public.gifts(category_id,name,slug,description,image_url,price_cents,initial_quantity,display_order)
select c.id,x.name,x.slug,'Presente simbólico para celebrar o nosso casamento.',x.image_url,x.price_cents,x.initial_quantity,x.display_order
from public.gift_categories c cross join (values
  ('Chaleira elétrica','chaleira-eletrica','/gifts/01.webp',15000,2,1),
  ('Sanduicheira e grill','sanduicheira-e-grill','/gifts/02.webp',17500,2,2),
  ('Liquidificador','liquidificador','/gifts/03.webp',25000,3,3),
  ('Mixer de mão','mixer-de-mao','/gifts/04.webp',27500,2,4),
  ('Cafeteira de cápsulas','cafeteira-de-capsulas','/gifts/05.webp',45000,2,5),
  ('Panela de pressão elétrica','panela-de-pressao-eletrica','/gifts/06.webp',55000,2,6),
  ('Air fryer','air-fryer','/gifts/07.webp',65000,2,7),
  ('Batedeira planetária','batedeira-planetaria','/gifts/08.webp',85000,1,8)
) x(name,slug,image_url,price_cents,initial_quantity,display_order) where c.slug='eletroportateis-de-cozinha';

insert into public.gift_categories(name,slug,display_order) values ('Utensílios e mesa posta','utensilios-e-mesa-posta',1);

insert into public.gifts(category_id,name,slug,description,image_url,price_cents,initial_quantity,display_order)
select c.id,x.name,x.slug,'Presente simbólico para celebrar o nosso casamento.',x.image_url,x.price_cents,x.initial_quantity,x.display_order
from public.gift_categories c cross join (values
  ('Jogo de panos de prato','jogo-de-panos-de-prato','/gifts/09.webp',7500,3,9),
  ('Jogo de copos','jogo-de-copos','/gifts/10.webp',10000,3,10),
  ('Potes herméticos de vidro','potes-hermeticos-de-vidro','/gifts/11.webp',12500,3,11),
  ('Jogo de taças','jogo-de-tacas','/gifts/12.webp',15000,3,12),
  ('Conjunto de travessas','conjunto-de-travessas','/gifts/13.webp',22500,2,13),
  ('Faqueiro de inox','faqueiro-de-inox','/gifts/14.webp',35000,2,14),
  ('Aparelho de jantar','aparelho-de-jantar','/gifts/15.webp',50000,2,15),
  ('Jogo de panelas','jogo-de-panelas','/gifts/16.webp',75000,2,16)
) x(name,slug,image_url,price_cents,initial_quantity,display_order) where c.slug='utensilios-e-mesa-posta';

insert into public.gift_categories(name,slug,display_order) values ('Cama, banho e decoração','cama-banho-e-decoracao',2);

insert into public.gifts(category_id,name,slug,description,image_url,price_cents,initial_quantity,display_order)
select c.id,x.name,x.slug,'Presente simbólico para celebrar o nosso casamento.',x.image_url,x.price_cents,x.initial_quantity,x.display_order
from public.gift_categories c cross join (values
  ('Jogo de toalhas de rosto','jogo-de-toalhas-de-rosto','/gifts/17.webp',7500,3,17),
  ('Par de travesseiros','par-de-travesseiros','/gifts/18.webp',15000,3,18),
  ('Manta para sofá','manta-para-sofa','/gifts/19.webp',17500,2,19),
  ('Jogo de toalhas de banho','jogo-de-toalhas-de-banho','/gifts/20.webp',22500,3,20),
  ('Jogo de lençóis de casal','jogo-de-lencois-de-casal','/gifts/21.webp',30000,3,21),
  ('Kit de roupões para o casal','kit-de-roupoes-para-o-casal','/gifts/22.webp',35000,2,22),
  ('Edredom de casal','edredom-de-casal','/gifts/23.webp',40000,2,23),
  ('Tapete para sala','tapete-para-sala','/gifts/24.webp',45000,2,24)
) x(name,slug,image_url,price_cents,initial_quantity,display_order) where c.slug='cama-banho-e-decoracao';

insert into public.gift_categories(name,slug,display_order) values ('Móveis e eletrodomésticos','moveis-e-eletrodomesticos',3);

insert into public.gifts(category_id,name,slug,description,image_url,price_cents,initial_quantity,display_order)
select c.id,x.name,x.slug,'Presente simbólico para celebrar o nosso casamento.',x.image_url,x.price_cents,x.initial_quantity,x.display_order
from public.gift_categories c cross join (values
  ('Aspirador de pó vertical','aspirador-de-po-vertical','/gifts/25.webp',45000,2,25),
  ('Micro-ondas','micro-ondas','/gifts/26.webp',75000,2,26),
  ('Robô aspirador','robo-aspirador','/gifts/27.webp',100000,1,27),
  ('Smart TV','smart-tv','/gifts/28.webp',200000,1,28),
  ('Mesa de jantar com cadeiras','mesa-de-jantar-com-cadeiras','/gifts/29.webp',225000,1,29),
  ('Sofá','sofa','/gifts/30.webp',250000,1,30),
  ('Máquina de lavar roupas','maquina-de-lavar-roupas','/gifts/31.webp',275000,1,31),
  ('Geladeira','geladeira','/gifts/32.webp',325000,1,32)
) x(name,slug,image_url,price_cents,initial_quantity,display_order) where c.slug='moveis-e-eletrodomesticos';

insert into public.gift_categories(name,slug,display_order) values ('Presentes e experiências para o casal','presentes-e-experiencias-para-o-casal',4);

insert into public.gifts(category_id,name,slug,description,image_url,price_cents,initial_quantity,display_order)
select c.id,x.name,x.slug,'Presente simbólico para celebrar o nosso casamento.',x.image_url,x.price_cents,x.initial_quantity,x.display_order
from public.gift_categories c cross join (values
  ('Noite de pizza para dois','noite-de-pizza-para-dois','/gifts/33.webp',10000,4,33),
  ('Cinema para dois','cinema-para-dois','/gifts/34.webp',12500,3,34),
  ('Dia de jogos para o noivo','dia-de-jogos-para-o-noivo','/gifts/35.webp',17500,3,35),
  ('Jantar romântico para dois','jantar-romantico-para-dois','/gifts/36.webp',35000,3,36),
  ('Massagem relaxante para o casal','massagem-relaxante-para-o-casal','/gifts/37.webp',42500,2,37),
  ('Roupas novas para o casal','roupas-novas-para-o-casal','/gifts/38.webp',50000,3,38),
  ('Dia de beleza para a noiva','dia-de-beleza-para-a-noiva','/gifts/39.webp',65000,2,39),
  ('Ingressos para um show a dois','ingressos-para-um-show-a-dois','/gifts/40.webp',75000,1,40)
) x(name,slug,image_url,price_cents,initial_quantity,display_order) where c.slug='presentes-e-experiencias-para-o-casal';

insert into public.gift_categories(name,slug,display_order) values ('Lua de mel','lua-de-mel',5);

insert into public.gifts(category_id,name,slug,description,image_url,price_cents,initial_quantity,display_order)
select c.id,x.name,x.slug,'Presente simbólico para celebrar o nosso casamento.',x.image_url,x.price_cents,x.initial_quantity,x.display_order
from public.gift_categories c cross join (values
  ('Café da manhã na lua de mel','cafe-da-manha-na-lua-de-mel','/gifts/41.webp',15000,4,41),
  ('Passeio guiado para dois','passeio-guiado-para-dois','/gifts/42.webp',25000,3,42),
  ('Passeio de barco para o casal','passeio-de-barco-para-o-casal','/gifts/43.webp',35000,3,43),
  ('Mala de viagem','mala-de-viagem','/gifts/44.webp',45000,2,44),
  ('Incentivo à lua de mel','incentivo-a-lua-de-mel','/gifts/45.webp',50000,3,45),
  ('Diária de hotel na lua de mel','diaria-de-hotel-na-lua-de-mel','/gifts/46.webp',70000,3,46),
  ('Ensaio fotográfico na lua de mel','ensaio-fotografico-na-lua-de-mel','/gifts/47.webp',80000,2,47),
  ('Cota para as passagens da lua de mel','cota-para-as-passagens-da-lua-de-mel','/gifts/48.webp',125000,2,48)
) x(name,slug,image_url,price_cents,initial_quantity,display_order) where c.slug='lua-de-mel';

create function public.wedding_update_settings(p_actor uuid,p_settings jsonb,p_payment jsonb) returns void
language plpgsql set search_path='' as $$
begin
  perform private.require_admin(p_actor);
  perform pg_advisory_xact_lock(67402381);
  update public.wedding_settings set
    groom_name=p_settings->>'groom_name',bride_name=p_settings->>'bride_name',wedding_date=(p_settings->>'wedding_date')::date,
    ceremony_time=nullif(p_settings->>'ceremony_time','')::time,venue_name=p_settings->>'venue_name',city=p_settings->>'city',
    venue_address=nullif(p_settings->>'venue_address',''),maps_url=nullif(p_settings->>'maps_url',''),
    rsvp_deadline=(p_settings->>'rsvp_deadline')::timestamptz,rsvp_enabled=(p_settings->>'rsvp_enabled')::boolean,
    gifts_enabled=(p_settings->>'gifts_enabled')::boolean,dress_code=nullif(p_settings->>'dress_code',''),
    parking=nullif(p_settings->>'parking',''),additional_information=nullif(p_settings->>'additional_information',''),
    retention_days=(p_settings->>'retention_days')::integer,visual=p_settings->'visual',updated_at=now()
  where id=1;
  update public.payment_settings set pix_key=nullif(p_payment->>'pix_key',''),pix_key_type=nullif(p_payment->>'pix_key_type',''),
    beneficiary_name=nullif(p_payment->>'beneficiary_name',''),beneficiary_city=nullif(p_payment->>'beneficiary_city',''),
    payment_enabled=(p_payment->>'payment_enabled')::boolean,payment_instructions=nullif(p_payment->>'payment_instructions',''),
    reservation_minutes=(p_payment->>'reservation_minutes')::integer,updated_at=now()
  where id=1;
  insert into public.audit_logs(admin_user_id,action,entity_type) values(p_actor,'settings_updated','settings');
end $$;

create function public.wedding_update_catalog(p_actor uuid,p_kind text,p_id uuid,p_data jsonb) returns uuid
language plpgsql set search_path='' as $$
declare
  target uuid := coalesce(p_id,gen_random_uuid());
  active boolean := (p_data->>'is_active')::boolean;
  position integer := (p_data->>'display_order')::integer;
  committed integer;
begin
  perform private.require_admin(p_actor);
  perform public.wedding_expire();
  if p_kind='gift' then
    select coalesce(sum(quantity),0) into committed from public.inventory_reservations where gift_id=target
      and status in ('active','held','fulfilled');
    if committed>(p_data->>'initial_quantity')::integer then raise exception 'unavailable'; end if;
    insert into public.gifts(id,category_id,name,slug,description,image_url,price_cents,initial_quantity,display_order,is_active)
    values(target,(p_data->>'category_id')::uuid,p_data->>'name',p_data->>'slug',p_data->>'description',
      nullif(p_data->>'image_url',''),(p_data->>'price_cents')::integer,(p_data->>'initial_quantity')::integer,position,active)
    on conflict(id) do update set category_id=excluded.category_id,name=excluded.name,slug=excluded.slug,description=excluded.description,
      image_url=excluded.image_url,price_cents=excluded.price_cents,initial_quantity=excluded.initial_quantity,
      display_order=excluded.display_order,is_active=excluded.is_active,updated_at=now();
  elsif p_kind='category' then
    insert into public.gift_categories(id,name,slug,display_order,is_active) values(target,p_data->>'name',p_data->>'slug',position,active)
    on conflict(id) do update set name=excluded.name,slug=excluded.slug,display_order=excluded.display_order,is_active=excluded.is_active;
  elsif p_kind='gallery' then
    insert into public.gallery_images(id,image_url,alt_text,caption,display_order,is_active)
    values(target,p_data->>'image_url',p_data->>'alt_text',nullif(p_data->>'caption',''),position,active)
    on conflict(id) do update set image_url=excluded.image_url,alt_text=excluded.alt_text,caption=excluded.caption,
      display_order=excluded.display_order,is_active=excluded.is_active;
  else raise exception 'invalid';
  end if;
  insert into public.audit_logs(admin_user_id,action,entity_type,entity_id) values(p_actor,'catalog_updated',p_kind,target);
  return target;
end $$;

revoke all on function public.wedding_update_settings(uuid,jsonb,jsonb) from public,anon,authenticated;
revoke all on function public.wedding_update_catalog(uuid,text,uuid,jsonb) from public,anon,authenticated;
grant execute on function public.wedding_update_settings(uuid,jsonb,jsonb) to service_role;
grant execute on function public.wedding_update_catalog(uuid,text,uuid,jsonb) to service_role;
