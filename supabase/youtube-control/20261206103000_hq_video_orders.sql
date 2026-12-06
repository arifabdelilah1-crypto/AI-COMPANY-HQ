create schema if not exists hq_youtube;
revoke all on schema hq_youtube from public,anon,authenticated;
create table hq_youtube.orders (
  id uuid primary key references public.video_orders(id) on delete cascade,
  request_id uuid not null unique,
  actor uuid not null,
  channel_id uuid not null references public.channels(id) on delete cascade,
  created_at timestamptz not null default now()
);
alter table hq_youtube.orders enable row level security;

create function public.hq_youtube_channels() returns jsonb
language sql stable security definer set search_path='' as $$
 with profiles as (
  select c.id,c.title,c.language,c.connected,
    exists(select 1 from public.channel_tokens t where t.channel_id=c.id) token_ready,
    coalesce(s.enabled,false) schedule_enabled,s.timezone,
    coalesce(s.enabled,false) and s.method='youtube' and cardinality(s.days)>0 and cardinality(s.times)>0 and
    not exists(select 1 from jsonb_array_elements(case when jsonb_typeof(s.targets)='array' then s.targets else '[]'::jsonb end) t
      where (t->>'platform') is distinct from 'youtube' or t->>'method'='blotato') as youtube_only,
    (select count(*) from public.video_orders o where o.channel_id=c.id and o.status='pending') pending
  from public.channels c left join public.publish_schedules s on s.channel_id=c.id
 )
 select coalesce(jsonb_agg(to_jsonb(p) order by p.title),'[]'::jsonb) from profiles p;
$$;

create function public.hq_queue_video(channel uuid, actor uuid, request_id uuid, automatic boolean)
returns jsonb language plpgsql security definer set search_path='' as $$
declare profile jsonb; idea uuid; order_id uuid; last_style text; last_look text; last_length text; existing uuid;
begin
  if channel is null or actor is null or request_id is null or automatic is null then
    raise exception 'Missing video order authorization' using errcode='22023';
  end if;
  perform pg_advisory_xact_lock(hashtext('hq_queue_video'));
  select o.id into existing from hq_youtube.orders o where o.request_id=hq_queue_video.request_id and o.actor=hq_queue_video.actor;
  if found then return jsonb_build_object('order_id',existing,'already_queued',true); end if;
  select x into profile from jsonb_array_elements(public.hq_youtube_channels()) x where x->>'id'=channel::text;
  if profile is null or not coalesce((profile->>'connected')::boolean,false) or not coalesce((profile->>'token_ready')::boolean,false) then
    raise exception 'Channel must be connected to YouTube' using errcode='22023';
  end if;
  if automatic and not coalesce((profile->>'youtube_only')::boolean,false) then
    raise exception 'This channel has no eligible YouTube-only schedule. Choose review mode.' using errcode='22023';
  end if;
  if (select count(*) from hq_youtube.orders where created_at>now()-interval '24 hours')>=3 then
    raise exception 'HQ’s limit of three video orders per 24 hours has been reached' using errcode='22023';
  end if;
  if exists(select 1 from hq_youtube.orders o where o.channel_id=channel and o.created_at>now()-interval '24 hours')
    or exists(select 1 from public.video_orders o where o.channel_id=channel and o.status='pending')
    or exists(select 1 from public.video_runs r where r.channel_id=channel and r.status in ('queued','running'))
  then raise exception 'This channel already has recent or active video work' using errcode='22023'; end if;
  select i.id into idea from public.ideas i
    where i.channel_id=channel and i.stage in ('new','shortlisted','assigned')
      and not exists(select 1 from public.video_orders o where o.idea_id=i.id and o.status<>'cancelled')
      and not exists(select 1 from public.video_runs r where r.idea_id=i.id)
    order by i.score desc nulls last,i.created_at desc,i.id limit 1 for update of i skip locked;
  if not found then raise exception 'No unused saved idea is available for this channel' using errcode='22023'; end if;
  select o.style,o.look,o.length into last_style,last_look,last_length
    from public.video_orders o where o.channel_id=channel and o.status='started' order by o.created_at desc limit 1;
  if last_style is not null and (last_style not in ('stock','story','quiz') or last_length not in ('short30','short45','short60')) then
    raise exception 'This channel uses a format outside HQ’s short-video pilot. Use YouTube Control for this channel.' using errcode='22023';
  end if;
  insert into public.video_orders(channel_id,idea_id,style,look,publish,length,owner_id)
    values(channel,idea,coalesce(last_style,'stock'),last_look,case when automatic then 'next' else 'ask' end,coalesce(last_length,'short45'),null)
    returning id into order_id;
  insert into hq_youtube.orders(id,request_id,actor,channel_id) values(order_id,request_id,actor,channel);
  return jsonb_build_object('order_id',order_id,'mode',case when automatic then 'next' else 'review' end);
end;
$$;
revoke all on function public.hq_youtube_channels(),public.hq_queue_video(uuid,uuid,uuid,boolean) from public,anon,authenticated;
grant execute on function public.hq_youtube_channels(),public.hq_queue_video(uuid,uuid,uuid,boolean) to service_role;

create function hq_youtube.guard_publish_target() returns trigger
language plpgsql security definer set search_path='' as $$
begin
  if exists (select 1 from hq_youtube.orders h join public.video_orders o on o.id=h.id
    join public.render_jobs j on j.id=new.render_job_id and j.idea_id=o.idea_id
    where o.publish='next' and h.channel_id=j.channel_id) then
    if new.platform is distinct from 'youtube' then
      raise exception 'HQ automatic video orders only support YouTube publication' using errcode='22023';
    end if;
    if not exists (select 1 from public.channels c join public.publish_schedules s on s.channel_id=c.id
      where c.id=new.channel_id and c.connected and s.enabled) then
      raise exception 'The YouTube channel or schedule is no longer enabled' using errcode='22023';
    end if;
  end if;
  return new;
end;
$$;
revoke all on function hq_youtube.guard_publish_target() from public,anon,authenticated;
create trigger hq_youtube_publish_target before insert on public.publish_queue
for each row execute function hq_youtube.guard_publish_target();
