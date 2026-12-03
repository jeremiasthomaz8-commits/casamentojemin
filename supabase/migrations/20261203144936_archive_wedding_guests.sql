create or replace function public.wedding_save_group(p_data jsonb,p_key uuid,p_hash text,p_actor uuid default null,p_group uuid default null)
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
  previous_archived_at timestamptz;
  archive_requested boolean;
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
    if p_data ? 'set_archived' then
      if p_group is null or jsonb_typeof(p_data->'set_archived') is distinct from 'boolean' then
        raise exception 'invalid';
      end if;
      archive_requested := (p_data->>'set_archived')::boolean;
      select archived_at into previous_archived_at
      from public.rsvp_groups where id=p_group and anonymized_at is null for update;
      if not found then raise exception 'not_found'; end if;
      if (previous_archived_at is not null) <> archive_requested then
        update public.rsvp_groups
        set archived_at=case when archive_requested then now() end,updated_at=now()
        where id=p_group;
        insert into public.audit_logs(admin_user_id,action,entity_type,entity_id)
        values(p_actor,case when archive_requested then 'guest_archived' else 'guest_restored' end,'guest',p_group);
      end if;
      return p_group;
    end if;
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
      archived_at=case (p_data->>'archived')::boolean
        when true then coalesce(archived_at,now())
        when false then null
        else archived_at
      end,updated_at=now()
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
