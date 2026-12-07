create function public.hq_recipe_site_monitor() returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare finish date := (now() at time zone 'America/Los_Angeles')::date-3;
begin
 if auth.uid() is null or not exists(select 1 from company_hq.company_members where user_id=auth.uid()) then
   raise exception 'HQ access requires CEO membership' using errcode='42501';
 end if;
 return (
 with sites as (
  select id,domain from public.sites where tracked and domain in ('foodzauber.blog','kochliebe.online','rezeptflow.blog',
    'schnelllecker.blog','rezeptnest.blog','yumrezept.blog','airfryer-rezepte.blog','plaetzchenrezepte.blog',
    'zimtschneckenrezept.blog','waffelnrezept.blog','kaesekuchenrezept.blog','gulaschrezept.blog','pfannkuchenrezept.blog')
 ), search_data as (
  select g.site_id,sum(g.clicks) filter(where g.date>=finish-27) clicks,
    sum(g.impressions) filter(where g.date>=finish-27) impressions,
    sum(g.clicks) filter(where g.date<finish-27) prior_clicks,
    count(*) filter(where g.date>=finish-27) search_days,
    count(*) filter(where g.date<finish-27) prior_search_days,max(g.date) latest_search
  from public.gsc_daily g join sites s on s.id=g.site_id
  where g.date between finish-55 and finish group by g.site_id
 ), analytics as (
  select g.site_id,sum(g.sessions) sessions,count(*) analytics_days,max(g.date) latest_analytics
  from public.ga4_daily g join sites s on s.id=g.site_id where g.date between finish-27 and finish group by g.site_id
 ), indexing as (
  select u.site_id,count(*) filter(where u.verdict='PASS') indexed,
    count(*) filter(where u.verdict is not null and u.verdict<>'PASS') other_inspected
  from public.url_index u join sites s on s.id=u.site_id where u.article_id is not null group by u.site_id
 ), monitoring as (
  select s.domain,g.clicks,g.impressions,g.prior_clicks,coalesce(g.search_days,0) search_days,
    coalesce(g.prior_search_days,0) prior_search_days,g.latest_search,a.sessions,
    coalesce(a.analytics_days,0) analytics_days,a.latest_analytics,i.indexed,i.other_inspected
  from sites s left join search_data g on g.site_id=s.id left join analytics a on a.site_id=s.id left join indexing i on i.site_id=s.id
 ), refs as (
  select s.domain,d.source,sum(d.sessions) sessions
  from public.ga4_source_daily d join sites s on s.id=d.site_id
  where d.date between finish-27 and finish and lower(d.medium)='referral'
    and d.source ~ '^[a-zA-Z0-9.-]{1,200}$' and d.source <> s.domain and d.source <> 'www.'||s.domain
  group by s.domain,d.source order by sessions desc,s.domain,d.source limit 20
 )
 select jsonb_build_object('start_date',finish-27,'end_date',finish,'previous_start',finish-55,'previous_end',finish-28,
  'sites',coalesce((select jsonb_agg(to_jsonb(m) order by m.domain) from monitoring m),'[]'::jsonb),
  'referrals',coalesce((select jsonb_agg(to_jsonb(r) order by r.sessions desc,r.domain,r.source) from refs r),'[]'::jsonb))
 );
end;
$$;
revoke all on function public.hq_recipe_site_monitor() from public,anon,authenticated;
grant execute on function public.hq_recipe_site_monitor() to authenticated;
