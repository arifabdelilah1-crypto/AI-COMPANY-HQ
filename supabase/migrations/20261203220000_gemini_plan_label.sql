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
      'mode','Gemini draft','generated_at',now(),'assignments',proposed->'assignments',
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
