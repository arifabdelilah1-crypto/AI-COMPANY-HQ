create table company_hq.recipe_refresh_proposals (
  id uuid primary key default gen_random_uuid(),
  mission_id uuid not null references company_hq.missions(id),
  page_url text not null check (page_url like 'https://%'),
  page_name text not null,
  current_title text not null,
  proposed_title text,
  proposed_description text,
  editorial_note text not null,
  evidence_start date not null,
  evidence_end date not null check (evidence_end >= evidence_start),
  impressions integer not null check (impressions > 0),
  clicks integer not null check (clicks between 0 and impressions),
  observed_days integer not null check (observed_days between 1 and 28),
  status text not null default 'Pending' check (status in ('Pending','Approved','Rejected')),
  decided_at timestamptz,
  unique(mission_id,page_url)
);
alter table company_hq.recipe_refresh_proposals enable row level security;
revoke all on company_hq.recipe_refresh_proposals from public, anon, authenticated;

with trial_mission as (
  select id from company_hq.missions where department_id='recipes'
    and title='Identify three recipe pages to refresh' order by created_at limit 1
)
insert into company_hq.recipe_refresh_proposals (
  mission_id,page_url,page_name,current_title,proposed_title,proposed_description,
  editorial_note,evidence_start,evidence_end,impressions,clicks,observed_days
)
select m.id,v.url,v.name,v.current_title,v.new_title,v.new_description,
  v.note,date '2026-11-03',date '2026-11-30',v.impressions,v.clicks,v.days
from trial_mission m cross join (values
  ('https://gulaschrezept.blog/garmethoden/gulasch-im-backofen/','Gulasch im Backofen',
   'Gulasch im Backofen: butterzart in 2,5 Std. bei 160 °C',
   'Gulasch im Backofen schmoren: 160 °C im Bräter',null,
   'Recommended first test. Keep the existing description and 2½-hour timing. Before changing the step heading from Topf to Bräter, verify that the instructions use an ovenproof roaster.',
   3144,72,28),
  ('https://pfannkuchenrezept.blog/klassisch/pfannkuchen-rezept-ohne-mineralwasser/','Pfannkuchen ohne Mineralwasser',
   'Pfannkuchen ohne Mineralwasser: fluffig nur mit Milch',null,
   'Pfannkuchen mit Milch statt Mineralwasser: So gelingen lockere, goldbraune Eierkuchen aus Mehl, Eiern und Milch. Einfach Schritt für Schritt.',
   'Keep the current title. Check the full Search Console report before evaluating a description test, because this page appears on only 16 days in the synced rows.',
   3258,72,16),
  ('https://gulaschrezept.blog/schwein-wild-andere/schweinegulasch-rezept-original/','Schweinegulasch nach Originalrezept',
   'Schweinegulasch Rezept: original wie bei Oma, super zart',
   'Schweinegulasch wie bei Oma: zart aus der Schulter',null,
   'Keep the current description, which already gives the cut, sauce and timings. Review the title as a test of a more specific cut-of-meat promise.',
   1807,43,28)
) v(url,name,current_title,new_title,new_description,note,impressions,clicks,days);

create function public.hq_recipe_proposals(mission uuid, proposal uuid default null, decision text default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare actor uuid := auth.uid();
begin
  if actor is null or not exists(select 1 from company_hq.company_members where user_id=actor) then
    raise exception 'HQ access requires CEO membership' using errcode='42501';
  end if;
  if not exists(select 1 from company_hq.missions m where m.id=mission and m.department_id='recipes') then
    raise exception 'Recipe mission is unavailable' using errcode='22023';
  end if;
  if proposal is not null or decision is not null then
    if proposal is null or decision is null or decision not in ('Approved','Rejected') then
      raise exception 'Select a proposal and a valid decision' using errcode='22023';
    end if;
    update company_hq.recipe_refresh_proposals set status=decision,decided_at=now()
      where id=proposal and mission_id=mission and status='Pending';
    if not found then raise exception 'This proposal has already been reviewed or is unavailable' using errcode='22023'; end if;
    insert into company_hq.audit_logs(actor,action,subject)
      values(actor,'review_recipe_proposal',proposal::text);
  end if;
  return (select coalesce(jsonb_agg(to_jsonb(p)-'mission_id' order by
    case p.page_name when 'Gulasch im Backofen' then 0 else 1 end,p.impressions desc,p.id),'[]'::jsonb)
    from company_hq.recipe_refresh_proposals p where p.mission_id=mission);
end;
$$;
revoke all on function public.hq_recipe_proposals(uuid,uuid,text) from public, anon, authenticated;
grant execute on function public.hq_recipe_proposals(uuid,uuid,text) to authenticated;
