create or replace function public.hq_approve_video_idea(channel uuid, actor uuid, request_id uuid, automatic boolean, chosen_idea uuid)
returns jsonb language plpgsql security definer set search_path='' as $$
declare profile jsonb; idea uuid; order_id uuid; last_style text; last_look text; last_length text; existing uuid;
begin
  if channel is null or actor is null or request_id is null or automatic is null or chosen_idea is null then
    raise exception 'Missing video order authorization' using errcode='22023';
  end if;
  perform pg_advisory_xact_lock(hashtext('hq_queue_video'));
  select h.id into existing from hq_youtube.orders h join public.video_orders o on o.id=h.id
    where h.request_id=hq_approve_video_idea.request_id and h.actor=hq_approve_video_idea.actor
      and o.channel_id=channel and o.idea_id=chosen_idea and o.publish=(case when automatic then 'next' else 'ask' end);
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

