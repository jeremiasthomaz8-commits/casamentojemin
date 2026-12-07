alter table public.gift_order_items
  alter column gift_id drop not null,
  add constraint gift_order_items_contribution_check
    check (gift_id is not null or (quantity = 1 and unit_price_cents between 1 and 10000000));

create unique index one_contribution_per_order_idx on public.gift_order_items(order_id) where gift_id is null;

create or replace function public.wedding_create_order(p_group uuid,p_key uuid,p_items jsonb,p_message text) returns uuid
language plpgsql set search_path='' as $$
declare
  target uuid;
  gift public.gifts%rowtype;
  payment public.payment_settings%rowtype;
  line record;
  total bigint := 0;
  contribution integer;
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
  if p_items is null or jsonb_typeof(p_items)<>'array' or jsonb_array_length(p_items) not between 1 and 49
  then raise exception 'invalid'; end if;
  for line in select * from jsonb_to_recordset(p_items) as i(id uuid,quantity integer,amount_cents integer) order by id loop
    if line.id is null then
      if contribution is not null or line.quantity is not null or line.amount_cents is null
        or line.amount_cents not between 1 and 10000000 then raise exception 'invalid'; end if;
      contribution:=line.amount_cents;
      total:=total+contribution;
      continue;
    end if;
    if line.amount_cents is not null or line.quantity is null then raise exception 'invalid'; end if;
    select g.* into gift from public.gifts g join public.gift_categories c on c.id=g.category_id
      where g.id=line.id and g.is_active and c.is_active;
    if not found or line.quantity not between 1 and 99 or public.wedding_stock(line.id)<line.quantity then
      raise exception 'unavailable';
    end if;
    total:=total+gift.price_cents*line.quantity;
  end loop;
  if total>2147483647 or (contribution is null and jsonb_array_length(p_items)>48) then raise exception 'invalid'; end if;
  insert into public.gift_orders(rsvp_group_id,idempotency_key,contributor_message,total_cents,expires_at,pix_snapshot)
  values(p_group,p_key,nullif(p_message,''),total,deadline,jsonb_build_object('key',payment.pix_key,
    'name',payment.beneficiary_name,'city',payment.beneficiary_city,'instructions',payment.payment_instructions))
  returning id into target;
  insert into public.gift_order_items(order_id,gift_id,gift_name_snapshot,unit_price_cents,quantity)
  select target,g.id,g.name,g.price_cents,i.quantity from jsonb_to_recordset(p_items) as i(id uuid,quantity integer)
    join public.gifts g on g.id=i.id;
  if contribution is not null then
    insert into public.gift_order_items(order_id,gift_name_snapshot,unit_price_cents,quantity)
    values(target,'Presente de valor livre',contribution,1);
  end if;
  insert into public.inventory_reservations(order_id,gift_id,quantity,expires_at)
  select target,i.id,i.quantity,deadline from jsonb_to_recordset(p_items) as i(id uuid,quantity integer)
    where i.id is not null;
  return target;
end $$;
