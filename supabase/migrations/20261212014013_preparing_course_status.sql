alter table public.courses drop constraint courses_status_check,
  add constraint courses_status_check check (status in ('ongoing', 'encore', 'preparing', 'on_hold', 'completed', 'canceled'));

comment on column public.courses.status is
  '강의 운영 상태: ongoing(진행), encore(앵콜), preparing(준비중), on_hold(보류), completed(완료), canceled(취소)';
