-- Scope the dispatch throttle to its singleton row. An unqualified UPDATE
-- is rejected by safe updates and rolls back the job leases in this RPC.
create or replace function public.email_claim(batch_size int) returns setof public.email_jobs language plpgsql set search_path=public as $$
begin
 update email_jobs set status='failed',error='SES 수락 여부 미확인 · 이벤트 대조 필요'
 where status='sending' and started<now()-interval '10 minutes';
 if not exists(select from email_dispatch where singleton is true and available_at<=clock_timestamp() for update skip locked) then return; end if;
 return query with picked as (
 select j.id from email_jobs j join email_campaigns a on a.id=j.campaign_id
 join courses b on b.id=j.course_id join email_settings s on s.course_id=j.course_id
 join course_free_students f on f.course_id=j.course_id
 where j.status='queued' and j.due<=now() and coalesce(j.leased_until,'-infinity')<=now()
 and a.enabled and b.free_webinar_at>now() and (a.step like 'manual:%' or not s.paused)
 and j.revision=f.search_revision and (a.days is null or j.due=email_due(b.free_webinar_at,a.days,a.at_time))
 order by (a.step='welcome') desc,j.due,j.id limit least(50,greatest(1,batch_size)) for update of j skip locked
 ) update email_jobs j set lease=gen_random_uuid(),leased_until=now()+interval '2 minutes'
 from picked where j.id=picked.id returning j.*;
 if found then
   update public.email_dispatch
      set available_at=clock_timestamp()+interval '1 second'
    where singleton is true;
 end if;
end $$;
