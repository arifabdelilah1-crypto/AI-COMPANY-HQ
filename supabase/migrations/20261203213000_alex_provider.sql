alter table company_hq.settings
  add column alex_paid_runs_remaining integer not null default 0
  check (alex_paid_runs_remaining between 0 and 100);

create table company_hq.alex_plan_runs (
  id uuid primary key default gen_random_uuid(),
  mission_id uuid not null references company_hq.missions(id),
  actor uuid not null,
  started_at timestamptz not null default now(),
  finished_at timestamptz,
  status text not null default 'reserved' check (status in ('reserved','saved','failed','mission_closed')),
  input_tokens integer check (input_tokens >= 0),
  output_tokens integer check (output_tokens >= 0)
);
create index alex_plan_runs_mission_idx on company_hq.alex_plan_runs(mission_id, started_at desc);
alter table company_hq.alex_plan_runs enable row level security;
revoke all on company_hq.alex_plan_runs from public, anon, authenticated;

create function public.hq_reserve_alex_run(ceo uuid, mission uuid) returns jsonb
language plpgsql security definer set search_path='' as $$
declare
  selected company_hq.missions%rowtype;
  instructions text;
  team jsonb;
  run_id uuid;
begin
  if not exists (select 1 from company_hq.company_members where user_id=ceo) then
    raise exception 'HQ access requires CEO membership' using errcode='42501';
  end if;
  select * into selected from company_hq.missions where id=mission and status='Open' for update;
  if not found then raise exception 'Mission is unavailable or closed' using errcode='22023'; end if;
  select e.instructions into instructions from company_hq.employees e where e.id='alex' and not e.paused;
  if not found then raise exception 'Alex is paused' using errcode='22023'; end if;
  if exists(select 1 from company_hq.alex_plan_runs where mission_id=mission and status='reserved'
      and started_at > now() - interval '2 minutes') then
    raise exception 'This mission already has a planning run in progress' using errcode='22023';
  end if;
  select jsonb_agg(jsonb_build_object('name',e.name,'role',e.role) order by e.name)
    into team from company_hq.employees e where not e.paused;
  update company_hq.settings set alex_paid_runs_remaining=alex_paid_runs_remaining-1
    where singleton and not execution_paused and alex_paid_runs_remaining>0;
  if not found then raise exception 'Paid planning is paused or has no approved runs' using errcode='22023'; end if;
  insert into company_hq.alex_plan_runs(mission_id,actor) values (mission,ceo) returning id into run_id;
  return jsonb_build_object('id',run_id,'instructions',instructions,'team',team,
    'title',selected.title,'objective',selected.objective,'priority',selected.priority,
    'department',(select name from company_hq.departments where id=selected.department_id));
end;
$$;

create function public.hq_finish_alex_run(run_id uuid, proposed jsonb, input_count integer, output_count integer)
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
      'mode','OpenAI draft','generated_at',now(),'assignments',proposed->'assignments',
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
revoke all on function public.hq_reserve_alex_run(uuid,uuid), public.hq_finish_alex_run(uuid,jsonb,integer,integer)
  from public, anon, authenticated;
grant execute on function public.hq_reserve_alex_run(uuid,uuid), public.hq_finish_alex_run(uuid,jsonb,integer,integer)
  to service_role;
