create or replace function company_hq.dispatch(action text, payload jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  actor uuid := auth.uid();
  subject text;
  selected_mission company_hq.missions%rowtype;
begin
  if actor is null or not exists (select 1 from company_hq.company_members m where m.user_id=actor) then
    raise exception 'HQ access requires CEO membership' using errcode='42501';
  end if;
  case action
    when 'dashboard' then
      return jsonb_build_object(
        'departments', (select jsonb_agg(to_jsonb(d) order by d.name) from company_hq.departments d),
        'employees', (select jsonb_agg(to_jsonb(e) order by (e.id <> 'alex'),e.name) from company_hq.employees e),
        'missions', coalesce((select jsonb_agg(to_jsonb(m)-'created_by' order by m.created_at desc) from
          (select * from company_hq.missions order by created_at desc limit 100) m), '[]'::jsonb),
        'plans', coalesce((select jsonb_object_agg(p.mission_id,p.plan) from company_hq.mission_plans p
          where p.mission_id in (select id from company_hq.missions order by created_at desc limit 100)), '{}'::jsonb),
        'open_missions', (select count(*) from company_hq.missions where status='Open'),
        'activity', coalesce((select jsonb_agg(to_jsonb(a)-'actor' order by a.id desc) from
          (select * from company_hq.audit_logs order by id desc limit 10) a), '[]'::jsonb),
        'gemini_runs_remaining', (select alex_paid_runs_remaining from company_hq.settings),
        'execution_paused', (select execution_paused from company_hq.settings));
    when 'create_mission' then
      insert into company_hq.missions (title,objective,department_id,priority,created_by)
        values (trim(payload->>'title'),trim(payload->>'objective'),payload->>'department_id',payload->>'priority',actor)
        returning id::text into subject;
    when 'generate_plan' then
      select * into selected_mission from company_hq.missions
        where id=(payload->>'id')::uuid and status='Open' for update;
      if not found then raise exception 'Mission is unavailable or already closed' using errcode='22023'; end if;
      if not exists (select 1 from company_hq.employees where id='alex' and not paused) then
        raise exception 'Alex is paused' using errcode='22023';
      end if;
      subject := selected_mission.id::text;
      insert into company_hq.mission_plans(mission_id, plan)
        values (selected_mission.id, company_hq.draft_plan(selected_mission))
        on conflict (mission_id) do update set plan=excluded.plan;
    when 'close_mission' then
      if coalesce(payload->>'status','') not in ('Completed','Cancelled') then
        raise exception 'Invalid mission status' using errcode='22023';
      end if;
      update company_hq.missions set status=payload->>'status'
        where id=(payload->>'id')::uuid and status='Open' returning id::text into subject;
      if subject is null then raise exception 'Mission is unavailable or already closed' using errcode='22023'; end if;
    when 'update_employee' then
      if jsonb_typeof(payload->'paused') is distinct from 'boolean' or
          coalesce(length(trim(payload->>'instructions')),0) not between 1 and 4000 then
        raise exception 'Enter valid employee instructions and status' using errcode='22023';
      end if;
      update company_hq.employees set instructions=trim(payload->>'instructions'),paused=(payload->>'paused')::boolean
        where id=payload->>'id' returning id into subject;
      if subject is null then raise exception 'Employee is unavailable' using errcode='22023'; end if;
    else
      raise exception 'Unknown HQ action' using errcode='22023';
  end case;
  insert into company_hq.audit_logs (actor,action,subject) values (actor,action,subject);
  return jsonb_build_object('id',subject);
end;
$$;
