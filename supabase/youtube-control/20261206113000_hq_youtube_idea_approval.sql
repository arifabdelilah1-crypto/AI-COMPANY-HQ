create function public.hq_youtube_idea_board(channel uuid) returns jsonb
language sql stable security definer set search_path='' as $$
  with candidates as (
    select i.id,coalesce(nullif(i.video_title,''),i.title) title,left(i.notes,500) notes,i.stage
    from public.ideas i join public.channels c on c.id=i.channel_id and c.connected
    where i.channel_id=channel and i.stage in ('new','shortlisted','assigned')
      and not exists(select 1 from public.video_orders o where o.idea_id=i.id and o.status<>'cancelled')
      and not exists(select 1 from public.video_runs r where r.idea_id=i.id)
    order by i.score desc nulls last,i.created_at desc,i.id limit 8
  ), approved as (
    select h.created_at,o.id,coalesce(nullif(i.video_title,''),i.title) title,
      o.status order_status,o.publish,v.status render_status,
      q.status publish_status,q.slot_at,
      (select count(*) from jsonb_array_elements(case when jsonb_typeof(to_jsonb(v.checks))='array'
        then to_jsonb(v.checks) else '[]'::jsonb end) c where c->>'ok'='false') failed_checks
    from hq_youtube.orders h join public.video_orders o on o.id=h.id
    join public.ideas i on i.id=o.idea_id
    left join lateral (select r.status,r.checks,r.render_job_id from public.video_runs r
      where r.idea_id=o.idea_id and r.channel_id=o.channel_id and r.created_at>=o.created_at
      order by r.created_at desc limit 1) v on true
    left join lateral (select p.status,p.slot_at from public.publish_queue p
      where p.render_job_id=v.render_job_id and p.platform='youtube' order by p.created_at desc limit 1) q on true
    where h.channel_id=channel order by h.created_at desc limit 8
  )
  select jsonb_build_object('ideas',coalesce((select jsonb_agg(to_jsonb(i)) from candidates i),'[]'::jsonb),
    'pending',(select count(*) from public.video_orders o where o.channel_id=channel and o.status='pending'),
    'orders',coalesce((select jsonb_agg(to_jsonb(o) order by o.created_at desc) from approved o),'[]'::jsonb));
$$;

create function public.hq_approve_video_idea(channel uuid, actor uuid, request_id uuid, automatic boolean, chosen_idea uuid)
returns jsonb language plpgsql security definer set search_path='' as $$
declare profile jsonb; idea uuid; order_id uuid; last_style text; last_look text; last_length text; existing uuid;
begin
  if channel is null or actor is null or request_id is null or automatic is null or chosen_idea is null then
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
    where i.id=chosen_idea and i.channel_id=channel and i.stage in ('new','shortlisted','assigned')
      and not exists(select 1 from public.video_orders o where o.idea_id=i.id and o.status<>'cancelled')
      and not exists(select 1 from public.video_runs r where r.idea_id=i.id)
    order by i.score desc nulls last,i.created_at desc,i.id limit 1 for update of i skip locked;
  if not found then raise exception 'The selected idea is unavailable or already used' using errcode='22023'; end if;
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

revoke all on function public.hq_youtube_idea_board(uuid),public.hq_approve_video_idea(uuid,uuid,uuid,boolean,uuid) from public,anon,authenticated;
grant execute on function public.hq_youtube_idea_board(uuid),public.hq_approve_video_idea(uuid,uuid,uuid,boolean,uuid) to service_role;
