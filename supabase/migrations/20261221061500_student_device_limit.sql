create table private.unlimited_students (
  student_id uuid primary key references public.profiles(id) on delete cascade
);
create table private.student_limit_log (
  student_id uuid not null, actor uuid not null, enabled boolean not null,
  changed_at timestamptz not null default clock_timestamp(), removed_devices uuid[] not null
);
revoke all on private.unlimited_students, private.student_limit_log from public, anon, authenticated;

create function public.admin_unlimited_students() returns uuid[]
language sql stable security definer set search_path='' as $$
  select array(select student_id from private.unlimited_students where exists
    (select 1 from public.profiles where id=auth.uid() and role='admin' and status='active'))
$$;
create function public.admin_set_unlimited(student uuid, enabled boolean) returns integer
language plpgsql security definer set search_path='' as $$
declare removed uuid[] := '{}';
begin
  if not exists (select 1 from public.profiles where id=auth.uid() and role='admin' and status='active')
    or enabled is null then raise insufficient_privilege; end if;
  perform 1 from public.profiles where id=student and role='student' for update;
  if not found then raise exception 'Mahasiswa tidak ditemukan'; end if;
  if enabled then
    insert into private.unlimited_students values(student) on conflict do nothing;
    if not found then return 0; end if;
  else
    delete from private.unlimited_students where student_id=student;
    if not found then return 0; end if;
    with released as (
      delete from public.device_sessions where profile_id=student and id in (
        select id from public.device_sessions where profile_id=student and is_active
        order by last_activity_at desc nulls last,last_login_at desc nulls last,id offset 2
      ) returning id
    ) select array(select id from released) into removed;
  end if;
  insert into private.student_limit_log(student_id,actor,enabled,removed_devices)
    values(student,auth.uid(),enabled,removed);
  return cardinality(removed);
end $$;
revoke all on function public.admin_unlimited_students(),public.admin_set_unlimited(uuid,boolean) from public,anon;
grant execute on function public.admin_unlimited_students(),public.admin_set_unlimited(uuid,boolean) to authenticated;
CREATE OR REPLACE FUNCTION public.register_or_refresh_student_device(p_device_identifier text, p_device_name text, p_device_type device_type, p_user_agent text DEFAULT NULL::text, p_ip_address inet DEFAULT NULL::inet)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'auth', 'private', 'pg_temp'
AS $function$
declare
  v_profile_id uuid := auth.uid();
  v_role text;
  v_status text;
  v_now timestamptz := now();
  v_existing public.device_sessions%rowtype;
  v_active_count integer := 0;
  v_session_id uuid;
begin
  if v_profile_id is null then
    raise exception 'Sesi login tidak ditemukan. Silakan masuk kembali.'
      using errcode = '42501';
  end if;

  if p_device_identifier is null or length(btrim(p_device_identifier)) = 0 then
    raise exception 'Identitas perangkat tidak ditemukan. Silakan muat ulang halaman login.'
      using errcode = '22023';
  end if;

  if p_device_name is null or length(btrim(p_device_name)) = 0 then
    raise exception 'Nama perangkat tidak ditemukan.'
      using errcode = '22023';
  end if;

  -- Serialize registrations for the same account so two simultaneous logins
  -- cannot both claim the final available slot.
  select p.role::text, p.status::text
  into v_role, v_status
  from public.profiles p
  where p.id = v_profile_id
  for update;

  if not found then
    raise exception 'Profil peserta tidak ditemukan.'
      using errcode = 'P0002';
  end if;

  if v_role <> 'student' or v_status <> 'active' then
    raise exception 'Akun peserta tidak aktif.'
      using errcode = '42501';
  end if;

  -- Archive and release device slots that have not been used for 30 days.
  insert into public.device_session_audit (
    profile_id,
    device_session_id,
    device_identifier,
    device_name,
    device_type,
    ip_address,
    user_agent,
    last_login_at,
    last_activity_at,
    event_type,
    actor_profile_id
  )
  select
    ds.profile_id,
    ds.id,
    ds.device_identifier,
    ds.device_name,
    ds.device_type,
    ds.ip_address,
    ds.user_agent,
    ds.last_login_at,
    ds.last_activity_at,
    'expired',
    v_profile_id
  from public.device_sessions ds
  where ds.profile_id = v_profile_id
    and ds.is_active = true
    and ds.last_activity_at < (v_now - interval '30 days');

  delete from public.device_sessions ds
  where ds.profile_id = v_profile_id
    and ds.is_active = true
    and ds.last_activity_at < (v_now - interval '30 days');

  select ds.*
  into v_existing
  from public.device_sessions ds
  where ds.profile_id = v_profile_id
    and ds.device_identifier = p_device_identifier
  limit 1;

  if found then
    if not v_existing.is_active then
      raise exception 'Perangkat ini telah dinonaktifkan. Silakan hubungi administrator.'
        using errcode = '42501';
    end if;

    update public.device_sessions
    set device_name = p_device_name,
        device_type = p_device_type,
        user_agent = nullif(btrim(p_user_agent), ''),
        ip_address = p_ip_address,
        last_login_at = v_now,
        last_activity_at = v_now,
        updated_at = v_now
    where id = v_existing.id
    returning id into v_session_id;

    return v_session_id;
  end if;

  select count(*)::integer
  into v_active_count
  from public.device_sessions ds
  where ds.profile_id = v_profile_id
    and ds.is_active = true;

  if v_active_count >= 2 and not exists (select 1 from private.unlimited_students where student_id=v_profile_id) then
    raise exception 'Batas maksimal 2 perangkat telah tercapai. Silakan hubungi administrator untuk mengganti perangkat.'
      using errcode = 'P0001';
  end if;

  insert into public.device_sessions (
    profile_id,
    device_identifier,
    device_name,
    device_type,
    user_agent,
    ip_address,
    is_active,
    last_login_at,
    last_activity_at,
    created_at,
    updated_at
  )
  values (
    v_profile_id,
    p_device_identifier,
    p_device_name,
    p_device_type,
    nullif(btrim(p_user_agent), ''),
    p_ip_address,
    true,
    v_now,
    v_now,
    v_now,
    v_now
  )
  returning id into v_session_id;

  return v_session_id;
end;
$function$
;