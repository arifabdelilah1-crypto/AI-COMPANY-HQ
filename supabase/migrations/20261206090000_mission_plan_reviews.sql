create table company_hq.mission_plan_reviews (
  mission_id uuid not null references company_hq.missions(id),
  revision text not null,
  decision text not null check (decision in ('Approved','Changes requested')),
  plan_snapshot jsonb not null,
  reviewed_by uuid not null,
  reviewed_at timestamptz not null default now(),
  primary key (mission_id,revision)
);
alter table company_hq.mission_plan_reviews enable row level security;
revoke all on company_hq.mission_plan_reviews from public, anon, authenticated;

create function public.hq_review_mission_plan(mission uuid, revision text, decision text) returns void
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
  perform 1 from company_hq.missions m where m.id=mission and m.status='Open' for update;
  if not found then raise exception 'This mission is no longer open' using errcode='22023'; end if;
  select p.plan into saved_plan from company_hq.mission_plans p where p.mission_id=mission for update;
  if not found or md5(saved_plan::text) is distinct from revision then
    raise exception 'The plan changed. Open the latest draft before reviewing it.' using errcode='22023';
  end if;
  insert into company_hq.mission_plan_reviews(mission_id,revision,decision,plan_snapshot,reviewed_by)
    values(mission,revision,decision,saved_plan,actor) on conflict do nothing;
  if not found then raise exception 'This plan has already been reviewed' using errcode='22023'; end if;
  insert into company_hq.audit_logs(actor,action,subject)
    values(actor,case decision when 'Approved' then 'approve_mission_plan' else 'request_mission_plan_changes' end,mission::text);
end;
$$;
revoke all on function public.hq_review_mission_plan(uuid,text,text) from public, anon, authenticated;
grant execute on function public.hq_review_mission_plan(uuid,text,text) to authenticated;

create or replace function public.ai_company_hq(action text, payload jsonb default '{}'::jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
declare result jsonb;
begin
  result := company_hq.dispatch(action,payload);
  if action <> 'dashboard' then return result; end if;
  return result || jsonb_build_object('plan_reviews',(
    select coalesce(jsonb_object_agg(p.key,jsonb_build_object(
      'revision',md5(p.value::text),'decision',r.decision,'reviewed_at',r.reviewed_at)), '{}'::jsonb)
    from jsonb_each(result->'plans') p
    left join company_hq.mission_plan_reviews r on r.mission_id=p.key::uuid and r.revision=md5(p.value::text)
  ));
end;
$$;
