-- ============================================================================
-- The Platform – المنصة | Supabase PostgreSQL Complete Setup
-- ----------------------------------------------------------------------------
-- شغل هذا السكربت مرة واحدة داخل Supabase -> SQL Editor -> Run
-- يحتوي على الجدول، قيود منع التضارب، تفعيل الحماية RLS، ودوال RPC الآمنة
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- 1. جدول الحجوزات الرئيسي
CREATE TABLE IF NOT EXISTS public.consultation_bookings (
  id TEXT PRIMARY KEY,
  service_name TEXT NOT NULL DEFAULT 'موعد زيارة الاستشارات',
  booth_id TEXT NOT NULL,
  booth_name TEXT NOT NULL,
  slot_id TEXT NOT NULL,
  start_time TEXT NOT NULL,
  end_time TEXT NOT NULL,
  period TEXT NOT NULL,
  slot_range TEXT NOT NULL,
  appointment_date TEXT NOT NULL DEFAULT '12/12/2026',
  visitor_name TEXT NOT NULL,
  visitor_phone TEXT NOT NULL,
  clean_phone TEXT NOT NULL,
  registered_at TEXT NOT NULL,
  registered_at_sql TEXT NOT NULL,
  created_timestamp BIGINT NOT NULL,
  CONSTRAINT uq_booth_slot UNIQUE (booth_id, slot_id),
  CONSTRAINT uq_phone_slot UNIQUE (clean_phone, slot_id)
);

CREATE INDEX IF NOT EXISTS idx_cb_booth_slot ON public.consultation_bookings (booth_id, slot_id);
CREATE INDEX IF NOT EXISTS idx_cb_phone_slot ON public.consultation_bookings (clean_phone, slot_id);

-- 2. تفعيل RLS وإغلاق الوصول المباشر للجدول (لحماية أسماء وأرقام الزوار)
ALTER TABLE public.consultation_bookings ENABLE ROW LEVEL SECURITY;

-- لا توجد أي سياسات SELECT/INSERT/DELETE عامة مباشرة على الجدول؛
-- كل التعامل يتم فقط عبر دوال RPC المحمية أدناه.

-- 3. دالة مساعدة للتحقق من صلاحية المسؤول عبر SHA-256
CREATE OR REPLACE FUNCTION public._verify_booking_admin(p_email TEXT, p_password TEXT)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_email_hash TEXT;
  v_pass_hash  TEXT;
BEGIN
  v_email_hash := encode(digest(convert_to(lower(trim(coalesce(p_email, ''))), 'UTF8'), 'sha256'), 'hex');
  v_pass_hash  := encode(digest(convert_to(coalesce(p_password, ''), 'UTF8'), 'sha256'), 'hex');
  RETURN v_email_hash = '40d1694ef76496ccb3e806a10244af08d74008bb47b4963fcd30095a62ef0d09'
     AND v_pass_hash  = '7b227299368fe1fced1b2c5da9cabc7cd024913c75c07bfbecf5a561ed5743fc';
END;
$$;

-- 4. دالة عامة للزوار: ترجع فقط (boothId, slotId) المحجوزة دون أي اسم أو رقم هاتف
CREATE OR REPLACE FUNCTION public.get_booked_slots()
RETURNS JSONB
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT jsonb_build_object(
    'ok', true,
    'booked', coalesce(
      (SELECT jsonb_agg(jsonb_build_object('boothId', booth_id, 'slotId', slot_id))
       FROM public.consultation_bookings),
      '[]'::jsonb
    )
  );
$$;

-- 5. دالة الحجز الذرية: تتحقق من التوفر + تمنع تضارب نفس الوقت عند مستشار آخر
CREATE OR REPLACE FUNCTION public.book_consultation(
  p_booth_id TEXT,
  p_slot_id TEXT,
  p_visitor_name TEXT,
  p_phone TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_booth_name TEXT;
  v_start TEXT;
  v_end TEXT;
  v_period TEXT;
  v_clean_name TEXT;
  v_clean_phone TEXT;
  v_clash_booth TEXT;
  v_now TIMESTAMPTZ := clock_timestamp();
  v_amman_ts TIMESTAMP := v_now AT TIME ZONE 'Asia/Amman';
  v_reg_fmt TEXT;
  v_reg_sql TEXT;
  v_slot_range TEXT;
  v_id TEXT;
  v_ts BIGINT;
BEGIN
  v_clean_name := trim(coalesce(p_visitor_name, ''));
  v_clean_phone := regexp_replace(coalesce(p_phone, ''), '\D', '', 'g');

  v_booth_name := CASE p_booth_id
    WHEN 'c1' THEN 'م. وسام مرعي'
    WHEN 'c2' THEN 'د. موسى صالح'
    WHEN 'c3' THEN 'أ. خضر عباسي'
    WHEN 'c4' THEN 'م. احمد غباري'
    WHEN 'c5' THEN 'أ. وائل عياد'
    ELSE NULL
  END;

  SELECT s.st, s.en, s.pr INTO v_start, v_end, v_period
  FROM (VALUES
    ('s01','10:00','10:15','صباحاً'),
    ('s02','10:15','10:30','صباحاً'),
    ('s03','10:30','10:45','صباحاً'),
    ('s04','10:45','11:00','صباحاً'),
    ('s05','11:15','11:30','صباحاً'),
    ('s06','11:30','11:45','صباحاً'),
    ('s07','11:45','12:00','صباحاً'),
    ('s08','12:00','12:15','مساءً'),
    ('s09','12:30','12:45','مساءً'),
    ('s10','12:45','1:00','مساءً'),
    ('s11','1:00','1:15','مساءً'),
    ('s12','1:15','1:30','مساءً'),
    ('s13','1:30','1:45','مساءً'),
    ('s14','1:45','2:00','مساءً'),
    ('s15','2:30','2:45','مساءً'),
    ('s16','2:45','3:00','مساءً'),
    ('s17','3:00','3:15','مساءً'),
    ('s18','3:15','3:30','مساءً'),
    ('s19','3:45','4:00','مساءً'),
    ('s20','4:00','4:15','مساءً'),
    ('s21','4:15','4:30','مساءً'),
    ('s22','4:30','4:45','مساءً'),
    ('s23','5:00','5:15','مساءً'),
    ('s24','5:15','5:30','مساءً'),
    ('s25','5:30','5:45','مساءً')
  ) AS s(id, st, en, pr)
  WHERE s.id = p_slot_id;

  IF v_booth_name IS NULL OR v_start IS NULL OR char_length(v_clean_name) < 2 OR char_length(v_clean_phone) < 8 THEN
    RETURN jsonb_build_object('ok', false, 'errorCode', 'INVALID_INPUT');
  END IF;

  -- 1. التحقق من عدم حجز نفس الوقت عند هذا المستشار
  IF EXISTS (SELECT 1 FROM public.consultation_bookings WHERE booth_id = p_booth_id AND slot_id = p_slot_id) THEN
    RETURN jsonb_build_object('ok', false, 'errorCode', 'SLOT_TAKEN');
  END IF;

  -- 2. التحقق من عدم حجز نفس الهاتف في نفس التوقيت عند مستشار آخر
  SELECT booth_name INTO v_clash_booth
  FROM public.consultation_bookings
  WHERE clean_phone = v_clean_phone AND slot_id = p_slot_id
  LIMIT 1;

  IF v_clash_booth IS NOT NULL THEN
    RETURN jsonb_build_object('ok', false, 'errorCode', 'TIME_CLASH', 'clashBoothName', v_clash_booth);
  END IF;

  v_ts := (extract(epoch FROM v_now) * 1000)::BIGINT;
  v_id := 'BK' || v_ts::TEXT || floor(random() * 900 + 100)::INT::TEXT;
  v_slot_range := 'من ' || v_start || ' إلى ' || v_end;
  v_reg_sql := to_char(v_amman_ts, 'YYYY-MM-DD HH24:MI:SS');
  v_reg_fmt := to_char(v_amman_ts, 'YYYY/MM/DD HH12:MI:SS AM');

  BEGIN
    INSERT INTO public.consultation_bookings (
      id, service_name, booth_id, booth_name, slot_id, start_time, end_time, period,
      slot_range, appointment_date, visitor_name, visitor_phone, clean_phone,
      registered_at, registered_at_sql, created_timestamp
    ) VALUES (
      v_id, 'موعد زيارة الاستشارات', p_booth_id, v_booth_name, p_slot_id, v_start, v_end, v_period,
      v_slot_range, '12/12/2026', v_clean_name, trim(p_phone), v_clean_phone,
      v_reg_fmt, v_reg_sql, v_ts
    );
  EXCEPTION WHEN unique_violation THEN
    IF EXISTS (SELECT 1 FROM public.consultation_bookings WHERE booth_id = p_booth_id AND slot_id = p_slot_id) THEN
      RETURN jsonb_build_object('ok', false, 'errorCode', 'SLOT_TAKEN');
    END IF;
    SELECT booth_name INTO v_clash_booth
    FROM public.consultation_bookings
    WHERE clean_phone = v_clean_phone AND slot_id = p_slot_id
    LIMIT 1;
    RETURN jsonb_build_object('ok', false, 'errorCode', 'TIME_CLASH', 'clashBoothName', coalesce(v_clash_booth, 'مستشار آخر'));
  END;

  RETURN jsonb_build_object(
    'ok', true,
    'booking', jsonb_build_object(
      'id', v_id,
      'boothId', p_booth_id,
      'boothName', v_booth_name,
      'slotId', p_slot_id,
      'startTime', v_start,
      'endTime', v_end,
      'period', v_period,
      'slotRange', v_slot_range,
      'slotTime', v_start || '–' || v_end,
      'visitorName', v_clean_name,
      'phone', trim(p_phone),
      'date', '12/12/2026',
      'registeredAt', v_reg_fmt,
      'registeredAtSql', v_reg_sql,
      'timestamp', v_ts
    )
  );
END;
$$;

-- 6. دوال لوحة الإدارة (لا تعمل إلا بالبريد وكلمة المرور الصحيحة)
CREATE OR REPLACE FUNCTION public.admin_get_bookings(p_email TEXT, p_password TEXT)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NOT public._verify_booking_admin(p_email, p_password) THEN
    RETURN jsonb_build_object('ok', false, 'errorCode', 'UNAUTHORIZED');
  END IF;

  RETURN jsonb_build_object(
    'ok', true,
    'bookings', coalesce(
      (SELECT jsonb_agg(jsonb_build_object(
        'id', id,
        'boothId', booth_id,
        'boothName', booth_name,
        'slotId', slot_id,
        'startTime', start_time,
        'endTime', end_time,
        'period', period,
        'slotRange', slot_range,
        'slotTime', start_time || '–' || end_time,
        'visitorName', visitor_name,
        'phone', visitor_phone,
        'date', appointment_date,
        'registeredAt', registered_at,
        'registeredAtSql', registered_at_sql,
        'timestamp', created_timestamp
      ) ORDER BY created_timestamp DESC)
       FROM public.consultation_bookings),
      '[]'::jsonb
    )
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_delete_booking(p_email TEXT, p_password TEXT, p_id TEXT)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NOT public._verify_booking_admin(p_email, p_password) THEN
    RETURN jsonb_build_object('ok', false, 'errorCode', 'UNAUTHORIZED');
  END IF;
  DELETE FROM public.consultation_bookings WHERE id = p_id;
  RETURN jsonb_build_object('ok', true);
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_reset_bookings(p_email TEXT, p_password TEXT)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NOT public._verify_booking_admin(p_email, p_password) THEN
    RETURN jsonb_build_object('ok', false, 'errorCode', 'UNAUTHORIZED');
  END IF;
  DELETE FROM public.consultation_bookings WHERE id IS NOT NULL;
  RETURN jsonb_build_object('ok', true);
END;
$$;

-- منح صلاحية تنفيذ الدوال فقط (مع بقاء الجدول مغلقاً)
REVOKE ALL ON FUNCTION public._verify_booking_admin(TEXT, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_booked_slots() TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.book_consultation(TEXT, TEXT, TEXT, TEXT) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.admin_get_bookings(TEXT, TEXT) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.admin_delete_booking(TEXT, TEXT, TEXT) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.admin_reset_bookings(TEXT, TEXT) TO anon, authenticated;
