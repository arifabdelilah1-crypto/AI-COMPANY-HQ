create function public.hq_set_model_allowance(attempts integer) returns integer
language plpgsql security definer set search_path='' as $$
declare already_used integer; granted integer;
begin
  if auth.uid() is null or not exists(select 1 from company_hq.company_members where user_id=auth.uid()) then
    raise exception 'HQ access requires CEO membership' using errcode='42501';
  end if;
  if attempts is null or attempts not between 0 and 5 then
    raise exception 'Choose between zero and five runs' using errcode='22023';
  end if;
  perform 1 from company_hq.settings where singleton and not execution_paused for update;
  if not found then raise exception 'Model execution is paused' using errcode='22023'; end if;
  select count(*) into already_used from company_hq.alex_plan_runs where started_at > now() - interval '24 hours';
  granted := greatest(0,least(attempts,5-already_used));
  update company_hq.settings set alex_paid_runs_remaining=granted where singleton;
  insert into company_hq.audit_logs(actor,action,subject) values(auth.uid(),'set_model_allowance',granted::text);
  return granted;
end;
$$;

create function public.hq_youtube_access() returns jsonb
language plpgsql stable security definer set search_path='' as $$
begin
  if auth.uid() is null or not exists(select 1 from company_hq.company_members where user_id=auth.uid()) then
    raise exception 'HQ access requires CEO membership' using errcode='42501';
  end if;
  return jsonb_build_object('actor',auth.uid(),'may_queue',not (select execution_paused from company_hq.settings where singleton));
end;
$$;
revoke all on function public.hq_set_model_allowance(integer),public.hq_youtube_access() from public,anon,authenticated;
grant execute on function public.hq_set_model_allowance(integer),public.hq_youtube_access() to authenticated;

update company_hq.employees e set instructions=e.instructions || E'\n\n' || t.lesson
from (values
 ('adam','YouTube Studio: check that the channel is connected and use its language and format. Start with one unused saved idea for a CEO-approved production run. Watch the YouTube Control queue for render failures and review holds. Use the next YouTube slot only for eligible channels. Do not alter channel schedules, add destinations, or retry a failed publication without checking what already posted.'),
 ('daniel','YouTube review: check the hook and factual claims, captions, voice, footage rights, misleading thumbnails, synthetic media disclosure, and channel language. Keep a video in review if checks fail or rights are unclear. Browse only approved channel and video evidence. Send publishing issues to the CEO.'),
 ('alex','YouTube delegation: Adam handles production and Daniel checks quality. Use YouTube Studio channel readiness before proposing a schedule. A CEO-approved run can produce one saved idea; the workflow may schedule it only when that channel is ready and YouTube is its sole destination. Shared model and production limits apply. Never assume a queued video was published.')
) t(employee_id,lesson)
where e.id=t.employee_id and position(t.lesson in e.instructions)=0;
