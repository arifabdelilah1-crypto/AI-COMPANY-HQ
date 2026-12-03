create table company_hq.mission_plans (
  mission_id uuid primary key references company_hq.missions(id),
  plan jsonb not null
);
alter table company_hq.mission_plans enable row level security;
revoke all on company_hq.mission_plans from public, anon, authenticated;

create function company_hq.draft_plan(mission company_hq.missions) returns jsonb
language sql stable set search_path='' as $$
  select jsonb_build_object(
    'objective', mission.objective,
    'priority', mission.priority,
    'mode', 'Rules-based draft',
    'generated_at', now(),
    'assignments', jsonb_build_array(
      jsonb_build_object('owner','Alex','deliverable','Confirm the outcome, constraints, deadline and evidence needed.',
        'acceptance','The mission has a measurable outcome and the required sources are identified.'),
      case mission.department_id
        when 'recipes' then jsonb_build_object('owner','Emma',
          'deliverable','Analyze the relevant pages. For a refresh mission, rank three candidates using the last 28 days of Search Console impressions and click-through rate.',
          'acceptance','Include URLs, dated metrics, proposed changes and the reason each page was selected.',
          'dependency','Verified read-only Search Console data or an export. Block the ranking until it is available.')
        when 'affiliate' then jsonb_build_object('owner','Sarah','deliverable','Review current affiliate performance against the mission objective.',
          'acceptance','Cite the reporting period, metrics and verified revenue source.')
        else jsonb_build_object('owner','Alex','deliverable','Identify the department owner and obtain read-only evidence needed for the objective.',
          'acceptance','Name the accountable owner and cite the source or record the missing access.')
      end,
      jsonb_build_object('owner','Daniel','deliverable','Review the proposed deliverable and flag unsupported claims or policy risks.',
        'acceptance','Verify recommendations against source evidence and list issues that require correction.',
        'dependency','Analysis and supporting evidence from the preceding assignment.')
    ),
    'review','CEO review required before dispatch. Publishing, external messages, spending, deletion and production changes require separate CEO approval.'
  );
$$;
revoke all on function company_hq.draft_plan(company_hq.missions) from public, anon, authenticated;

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
