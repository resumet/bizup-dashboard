alter table public.business_trip_reports add column document jsonb
  check (document is null or (jsonb_typeof(document) = 'object'
    and document ? 'receipts' and jsonb_typeof(document->'receipts') = 'array'));

update storage.buckets set allowed_mime_types = array_append(allowed_mime_types, 'image/webp')
where id = 'business-trip-reports' and not ('image/webp' = any(allowed_mime_types));
