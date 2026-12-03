alter table company_hq.alex_plan_runs add column relay_claimed_at timestamptz;

create function public.hq_claim_gemini_relay(ticket uuid) returns jsonb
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
    'title',m.title,'objective',m.objective,'priority',m.priority,'department',d.name,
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
revoke all on function public.hq_claim_gemini_relay(uuid) from public, anon, authenticated;
grant execute on function public.hq_claim_gemini_relay(uuid) to authenticated;
