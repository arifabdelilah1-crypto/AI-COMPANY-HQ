begin;
create schema company_hq;
revoke all on schema company_hq from public, anon, authenticated;
create table company_hq.company_members (
  user_id uuid primary key references auth.users(id) on delete cascade
);
create table company_hq.departments (
  id text primary key, name text not null, stage text not null check (stage in ('Operating','Planned'))
);
create table company_hq.employees (
  id text primary key, name text not null, role text not null, instructions text not null,
  paused boolean not null default false
);
create table company_hq.missions (
  id uuid primary key default gen_random_uuid(),
  title text not null check (length(trim(title)) between 1 and 120),
  objective text not null check (length(trim(objective)) between 1 and 4000),
  department_id text not null references company_hq.departments(id),
  priority text not null check (priority in ('Normal','High','Urgent')),
  status text not null default 'Open' check (status in ('Open','Completed','Cancelled')),
  created_by uuid references company_hq.company_members(user_id) on delete set null,
  created_at timestamptz not null default now()
);
create table company_hq.audit_logs (
  id bigint generated always as identity primary key, actor uuid,
  action text not null, subject text not null, created_at timestamptz not null default now()
);
create table company_hq.settings (
  singleton boolean primary key default true check (singleton), execution_paused boolean not null default true
);
alter table company_hq.company_members enable row level security;
alter table company_hq.departments enable row level security;
alter table company_hq.employees enable row level security;
alter table company_hq.missions enable row level security;
alter table company_hq.audit_logs enable row level security;
alter table company_hq.settings enable row level security;
revoke all on all tables in schema company_hq from public, anon, authenticated;
insert into company_hq.settings default values;
insert into company_hq.departments values
  ('recipes','Recipe publishing & SEO','Operating'), ('affiliate','Amazon Affiliate','Operating'),
  ('kdp','Amazon KDP','Operating'), ('youtube','YouTube','Operating'),
  ('digitech','Digitech Maroc','Operating'), ('etsy','Etsy','Planned'),
  ('beauty','Beauty E-commerce','Planned');
insert into company_hq.employees (id,name,role,instructions) values
  ('alex','Alex','General Manager','Plan CEO missions and coordinate execution. Escalate decisions to the CEO.'),
  ('emma','Emma','SEO & Growth Manager','Analyze organic performance and prioritize growth opportunities.'),
  ('adam','Adam','Technical Engineer','Investigate incidents and prepare technical improvements for review.'),
  ('sarah','Sarah','Financial Controller','Track revenue, spending, budgets and profitability using verified data.'),
  ('daniel','Daniel','Quality & Compliance Manager','Review deliverables and escalate quality or compliance risks.');
create function company_hq.dispatch(action text, payload jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  actor uuid := auth.uid();
  subject text;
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
        'open_missions', (select count(*) from company_hq.missions where status='Open'),
        'activity', coalesce((select jsonb_agg(to_jsonb(a)-'actor' order by a.id desc) from
          (select * from company_hq.audit_logs order by id desc limit 10) a), '[]'::jsonb),
        'execution_paused', (select execution_paused from company_hq.settings));
    when 'create_mission' then
      insert into company_hq.missions (title,objective,department_id,priority,created_by)
        values (trim(payload->>'title'),trim(payload->>'objective'),payload->>'department_id',payload->>'priority',actor)
        returning id::text into subject;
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
revoke all on function company_hq.dispatch(text,jsonb) from public, anon, authenticated;
create function public.ai_company_hq(action text, payload jsonb default '{}'::jsonb) returns jsonb
language sql security definer set search_path = '' as $$
  select company_hq.dispatch(action,payload);
$$;
revoke all on function public.ai_company_hq(text,jsonb) from public, anon, authenticated;
grant execute on function public.ai_company_hq(text,jsonb) to authenticated;
commit;
