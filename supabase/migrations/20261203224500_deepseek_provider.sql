alter table company_hq.alex_plan_runs add column provider text not null default 'gemini'
  check (provider in ('gemini','deepseek'));

create function public.hq_reserve_provider_run(ceo uuid, mission uuid, selected_provider text) returns jsonb
language plpgsql security definer set search_path='' as $$
declare reserved jsonb;
begin
  if selected_provider is null or selected_provider not in ('gemini','deepseek') then
    raise exception 'Choose Gemini or DeepSeek' using errcode='22023';
  end if;
  reserved := public.hq_reserve_alex_run(ceo,mission);
  update company_hq.alex_plan_runs set provider=selected_provider where id=(reserved->>'id')::uuid;
  return reserved;
end;
$$;
revoke all on function public.hq_reserve_provider_run(uuid,uuid,text) from public, anon, authenticated;
grant execute on function public.hq_reserve_provider_run(uuid,uuid,text) to service_role;

create or replace function public.hq_claim_gemini_relay(ticket uuid) returns jsonb
language plpgsql security definer set search_path='' as $$
declare
  actor_id uuid := auth.uid();
  run company_hq.alex_plan_runs%rowtype;
  context jsonb;
begin
  if actor_id is null or not exists (select 1 from company_hq.company_members where user_id=actor_id) then
    raise exception 'HQ access requires CEO membership' using errcode='42501';
  end if;
  update company_hq.alex_plan_runs r set relay_claimed_at=now()
    where r.id=ticket and r.actor=actor_id and r.status='reserved'
      and r.relay_claimed_at is null and r.started_at > now()-interval '90 seconds'
      and exists (select 1 from company_hq.settings s where s.singleton and not s.execution_paused)
    returning * into run;
  if not found then raise exception 'Invalid, expired, or already claimed plan run' using errcode='42501'; end if;
  select jsonb_build_object(
    'provider',run.provider,'title',m.title,'objective',m.objective,'priority',m.priority,'department',d.name,
    'instructions',a.instructions,'team',(select jsonb_agg(jsonb_build_object('name',e.name,'role',e.role) order by e.name)
      from company_hq.employees e where not e.paused))
    into context
    from company_hq.missions m join company_hq.departments d on d.id=m.department_id
    join company_hq.employees a on a.id='alex' and not a.paused
    where m.id=run.mission_id and m.status='Open';
  if not found then raise exception 'Mission or Alex is unavailable' using errcode='42501'; end if;
  return context;
end;
$$;

create or replace function public.hq_finish_alex_run(run_id uuid, proposed jsonb, input_count integer, output_count integer)
returns text language plpgsql security definer set search_path='' as $$
declare
  selected company_hq.missions%rowtype;
  reservation company_hq.alex_plan_runs%rowtype;
  outcome text;
begin
  select * into reservation from company_hq.alex_plan_runs where id=run_id and status='reserved' for update;
  if not found then raise exception 'Unknown or finished planning run' using errcode='22023'; end if;
  select * into selected from company_hq.missions where id=reservation.mission_id for update;
  outcome := case when proposed is null then 'failed' when selected.status<>'Open' then 'mission_closed' else 'saved' end;
  if outcome='saved' then
    insert into company_hq.mission_plans(mission_id,plan)
      values (selected.id,jsonb_build_object('objective',selected.objective,'priority',selected.priority,
      'mode',case reservation.provider when 'deepseek' then 'DeepSeek draft' else 'Gemini draft' end,'generated_at',now(),'assignments',proposed->'assignments',
      'review',proposed->>'review'))
      on conflict (mission_id) do update set plan=excluded.plan;
    insert into company_hq.audit_logs(actor,action,subject)
      values (reservation.actor,'generate_plan',selected.id::text);
  end if;
  update company_hq.alex_plan_runs set finished_at=now(),status=outcome,input_tokens=input_count,
    output_tokens=output_count where id=run_id;
  return outcome;
end;
$$;

