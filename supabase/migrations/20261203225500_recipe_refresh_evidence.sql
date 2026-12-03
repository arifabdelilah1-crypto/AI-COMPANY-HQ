create function public.hq_recipe_refresh_evidence(mission_id uuid) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare
  window_end date := (now() at time zone 'America/Los_Angeles')::date - 3;
begin
  if auth.uid() is null or not exists (
    select 1 from company_hq.company_members m where m.user_id=auth.uid()
  ) then
    raise exception 'HQ access requires CEO membership' using errcode='42501';
  end if;
  if not exists (select 1 from company_hq.missions m
    where m.id=mission_id and m.department_id='recipes') then
    raise exception 'Recipe mission is unavailable' using errcode='22023';
  end if;
  return (
    with recipe_domains(domain) as (values
      ('foodzauber.blog'), ('kochliebe.online'), ('rezeptflow.blog'), ('schnelllecker.blog'),
      ('rezeptnest.blog'), ('yumrezept.blog'), ('airfryer-rezepte.blog'), ('plaetzchenrezepte.blog'),
      ('zimtschneckenrezept.blog'), ('waffelnrezept.blog'), ('kaesekuchenrezept.blog'),
      ('gulaschrezept.blog'), ('pfannkuchenrezept.blog')
    ), scoped_sites as (
      select d.domain,s.id from recipe_domains d left join public.sites s on s.domain=d.domain and s.tracked
    ), observations as (
      select s.domain,g.site_id,g.date,g.page,g.clicks,g.impressions,g.position
      from scoped_sites s join public.gsc_page_daily g on g.site_id=s.id
      where g.date between window_end-27 and window_end
    ), coverage as (
      select s.domain,count(distinct o.date) as days_with_page_rows,max(o.date) as last_observed_day
      from scoped_sites s left join observations o on o.domain=s.domain group by s.domain
    ), totals as (
      select o.domain,o.page,count(distinct o.date) as observed_days,
        sum(o.clicks) as clicks,sum(o.impressions) as impressions,
        sum(o.position::double precision*o.impressions) filter(where o.position is not null) /
        nullif(sum(o.impressions) filter(where o.position is not null),0) as average_position
      from observations o
      where o.page ~ '^https://[^/]+/[^/]+/[^/]'
        and split_part(o.page,'/',3) in (o.domain,'www.'||o.domain)
        and split_part(o.page,'/',4) not in ('marken-geraete','category','tag','author')
        and exists (select 1 from public.url_index u where u.site_id=o.site_id
          and u.url=o.page and u.article_id is not null and u.verdict='PASS')
      group by o.domain,o.page
    ), ranked as (
      select t.domain,t.page,t.observed_days,t.clicks,t.impressions,
        round(100.0*t.clicks/t.impressions,2) as ctr_pct,
        round(t.average_position::numeric,1) as average_position
      from totals t join coverage c on c.domain=t.domain
      where t.impressions>=50 and 100.0*t.clicks < 3*t.impressions
        and t.average_position between 3 and 20 and c.days_with_page_rows>=14
      order by t.impressions desc,t.page limit 3
    )
    select jsonb_build_object(
      'source','Réseau de Control · synced Search Console page rows',
      'start_date',window_end-27,'end_date',window_end,
      'coverage',(select jsonb_agg(to_jsonb(c) order by c.domain) from coverage c),
      'candidates',coalesce((select jsonb_agg(to_jsonb(r) order by r.impressions desc,r.page) from ranked r),'[]'::jsonb)
    )
  );
end;
$$;
revoke all on function public.hq_recipe_refresh_evidence(uuid) from public, anon, authenticated;
grant execute on function public.hq_recipe_refresh_evidence(uuid) to authenticated;
