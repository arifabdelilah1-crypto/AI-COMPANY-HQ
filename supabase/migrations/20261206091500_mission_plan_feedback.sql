alter table company_hq.mission_plan_reviews add column feedback text;
drop function public.hq_review_mission_plan(uuid,text,text);
create function public.hq_review_mission_plan(mission uuid, revision text, decision text, feedback text default null) returns void
language plpgsql security definer set search_path='' as $$
declare
  actor uuid := auth.uid();
  saved_plan jsonb;
begin
  if actor is null or not exists(select 1 from company_hq.company_members where user_id=actor) then
    raise exception 'HQ access requires CEO membership' using errcode='42501';
  end if;
  if decision is null or decision not in ('Approved','Changes requested') then
    raise exception 'Choose a valid plan decision' using errcode='22023';
  end if;
  if decision='Changes requested' and coalesce(length(trim(feedback)),0) not between 1 and 1000 then
    raise exception 'Tell Alex what should change (1–1000 characters)' using errcode='22023';
  end if;
  perform 1 from company_hq.missions m where m.id=mission and m.status='Open' for update;
  if not found then raise exception 'This mission is no longer open' using errcode='22023'; end if;
  select p.plan into saved_plan from company_hq.mission_plans p where p.mission_id=mission for update;
  if not found or md5(saved_plan::text) is distinct from revision then
    raise exception 'The plan changed. Open the latest draft before reviewing it.' using errcode='22023';
  end if;
  insert into company_hq.mission_plan_reviews(mission_id,revision,decision,plan_snapshot,reviewed_by,feedback)
    values(mission,revision,decision,saved_plan,actor,case when decision='Changes requested' then trim(feedback) end) on conflict do nothing;
  if not found then raise exception 'This plan has already been reviewed' using errcode='22023'; end if;
  insert into company_hq.audit_logs(actor,action,subject)
    values(actor,case decision when 'Approved' then 'approve_mission_plan' else 'request_mission_plan_changes' end,mission::text);
end;
$$;
revoke all on function public.hq_review_mission_plan(uuid,text,text,text) from public, anon, authenticated;
grant execute on function public.hq_review_mission_plan(uuid,text,text,text) to authenticated;

create or replace function public.ai_company_hq(action text, payload jsonb default '{}'::jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
declare result jsonb;
begin
  result := company_hq.dispatch(action,payload);
  if action <> 'dashboard' then return result; end if;
  return result || jsonb_build_object('plan_reviews',(
    select coalesce(jsonb_object_agg(p.key,jsonb_build_object(
      'revision',md5(p.value::text),'decision',r.decision,'reviewed_at',r.reviewed_at,'feedback',r.feedback)), '{}'::jsonb)
    from jsonb_each(result->'plans') p
    left join company_hq.mission_plan_reviews r on r.mission_id=p.key::uuid and r.revision=md5(p.value::text)
  ));
end;
$$;
