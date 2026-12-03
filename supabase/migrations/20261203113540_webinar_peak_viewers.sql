alter table public.webinar_viewer_recordings
  add column peak_viewers bigint check (peak_viewers >= 0),
  add column peak_measured_at timestamptz,
  add check ((peak_viewers is null) = (peak_measured_at is null));

grant update (peak_viewers, peak_measured_at) on public.webinar_viewer_recordings to service_role;

create function public.record_webinar_peak_viewers() returns trigger
language plpgsql set search_path = '' as $$
begin
  update public.webinar_viewer_recordings
     set peak_viewers = new.viewers, peak_measured_at = new.measured_at
   where course_id = new.course_id and webinar_day = new.webinar_day
     and (peak_viewers is null or peak_viewers < new.viewers
       or (peak_viewers = new.viewers and peak_measured_at > new.measured_at));
  return null;
end;
$$;
revoke all on function public.record_webinar_peak_viewers() from public, anon, authenticated;

create trigger webinar_viewer_sample_peak after insert on public.webinar_viewer_samples
for each row when (new.status = 'measured') execute function public.record_webinar_peak_viewers();

update public.webinar_viewer_recordings r
   set peak_viewers = p.viewers, peak_measured_at = p.measured_at
  from (select distinct on (course_id, webinar_day) course_id, webinar_day, viewers, measured_at
          from public.webinar_viewer_samples where status = 'measured'
         order by course_id, webinar_day, viewers desc, measured_at asc) p
 where r.course_id = p.course_id and r.webinar_day = p.webinar_day;
