BEGIN;

CREATE TABLE public.student_session_rates (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    student_id UUID NOT NULL REFERENCES public.students(id) ON DELETE CASCADE,
    teacher_id UUID REFERENCES public.teachers(id) ON DELETE CASCADE,
    effective_from DATE NOT NULL,
    tuition_amount NUMERIC(12, 2),
    honor_amount NUMERIC(12, 2) NOT NULL CHECK (honor_amount >= 0),
    CHECK (
        (teacher_id IS NULL AND tuition_amount IS NOT NULL AND tuition_amount >= 0)
        OR (teacher_id IS NOT NULL AND tuition_amount IS NULL)
    )
);

CREATE UNIQUE INDEX student_session_rates_default_date
    ON public.student_session_rates (student_id, effective_from) WHERE teacher_id IS NULL;
CREATE UNIQUE INDEX student_session_rates_teacher_date
    ON public.student_session_rates (student_id, teacher_id, effective_from) WHERE teacher_id IS NOT NULL;

ALTER TABLE public.student_session_rates ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.student_session_rates FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT ON public.student_session_rates TO authenticated;

CREATE FUNCTION public.can_manage_session_honor()
RETURNS BOOLEAN
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $$
    SELECT EXISTS (
        SELECT 1 FROM public.users
        WHERE auth_user_id = auth.uid() AND status = 'Aktif'
          AND (category = 'Pemilik' OR category = 'Staff'
              OR role_id = '11111111-1111-1111-1111-000000000001')
    );
$$;

REVOKE ALL ON FUNCTION public.can_manage_session_honor() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.can_manage_session_honor() TO authenticated;

CREATE POLICY "Finance reads student rates" ON public.student_session_rates
    FOR SELECT TO authenticated USING (public.can_manage_session_honor());
CREATE POLICY "Finance adds student rates" ON public.student_session_rates
    FOR INSERT TO authenticated WITH CHECK (public.can_manage_session_honor());

ALTER TABLE public.attendance_records ADD COLUMN honor_amount NUMERIC(12, 2)
    CHECK (honor_amount >= 0);
ALTER TABLE public.payrolls
    ADD COLUMN missing_rate_sessions INTEGER NOT NULL DEFAULT 0,
    ALTER COLUMN total_amount TYPE NUMERIC(18, 2);
CREATE INDEX attendance_teacher_honor_date ON public.attendance_records (teacher_id, date)
    WHERE status IN ('Valid', 'ManualVerified');

DROP TRIGGER IF EXISTS trg_sync_teacher_rate_to_payrolls ON public.teachers;

CREATE FUNCTION public.snapshot_student_session_honor()
RETURNS TRIGGER
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
BEGIN
    IF TG_OP = 'UPDATE' THEN
        IF (OLD.student_id, OLD.teacher_id, OLD.date) IS NOT DISTINCT FROM
           (NEW.student_id, NEW.teacher_id, NEW.date) AND OLD.honor_amount IS NOT NULL THEN
            NEW.honor_amount := OLD.honor_amount;
            RETURN NEW;
        END IF;
    END IF;

    SELECT rate.honor_amount INTO NEW.honor_amount
    FROM public.student_session_rates rate
    WHERE rate.student_id = NEW.student_id
      AND (rate.teacher_id = NEW.teacher_id OR rate.teacher_id IS NULL)
      AND rate.effective_from <= NEW.date
    ORDER BY (rate.teacher_id IS NOT NULL) DESC, rate.effective_from DESC
    LIMIT 1;

    RETURN NEW;
END;
$$;

CREATE TRIGGER trg_snapshot_student_session_honor
    BEFORE INSERT OR UPDATE ON public.attendance_records
    FOR EACH ROW EXECUTE FUNCTION public.snapshot_student_session_honor();

CREATE FUNCTION public.recalculate_session_honor(target_teacher UUID, target_month DATE)
RETURNS VOID
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
BEGIN
    PERFORM pg_advisory_xact_lock(hashtextextended(target_teacher::text || ':' || to_char(target_month, 'YYYY-MM'), 0));

    INSERT INTO public.payrolls (
        teacher_id, period_month, total_sessions, rate_per_session, total_amount, missing_rate_sessions
    )
    SELECT target_teacher, to_char(target_month, 'YYYY-MM'), count(att.honor_amount), 0,
           coalesce(sum(att.honor_amount), 0), count(*) - count(att.honor_amount)
    FROM public.attendance_records att
    WHERE att.teacher_id = target_teacher
      AND att.date >= target_month AND att.date < target_month + interval '1 month'
      AND att.status IN ('Valid', 'ManualVerified')
    HAVING EXISTS (SELECT 1 FROM public.teachers WHERE id = target_teacher)
    ON CONFLICT (teacher_id, period_month) DO UPDATE
    SET total_sessions = EXCLUDED.total_sessions,
        rate_per_session = EXCLUDED.rate_per_session,
        total_amount = EXCLUDED.total_amount,
        missing_rate_sessions = EXCLUDED.missing_rate_sessions
    WHERE public.payrolls.status IS DISTINCT FROM 'Lunas';
END;
$$;

REVOKE ALL ON FUNCTION public.recalculate_session_honor(UUID, DATE) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.sync_payroll_on_attendance()
RETURNS TRIGGER
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
    old_teacher UUID;
    new_teacher UUID;
    old_month DATE;
    new_month DATE;
    period RECORD;
BEGIN
    IF TG_OP <> 'INSERT' THEN
        old_teacher := OLD.teacher_id;
        old_month := date_trunc('month', OLD.date::timestamp)::date;
    END IF;
    IF TG_OP <> 'DELETE' THEN
        new_teacher := NEW.teacher_id;
        new_month := date_trunc('month', NEW.date::timestamp)::date;
    END IF;
    IF TG_OP = 'UPDATE' AND
        (OLD.teacher_id, old_month, OLD.status, OLD.honor_amount) IS NOT DISTINCT FROM
        (NEW.teacher_id, new_month, NEW.status, NEW.honor_amount) THEN
        RETURN NULL;
    END IF;

    FOR period IN
        SELECT DISTINCT teacher_id, month_start
        FROM (VALUES (old_teacher, old_month), (new_teacher, new_month)) AS periods(teacher_id, month_start)
        WHERE month_start IS NOT NULL
        ORDER BY teacher_id, month_start
    LOOP
        PERFORM public.recalculate_session_honor(period.teacher_id, period.month_start);
    END LOOP;

    RETURN NULL;
END;
$$;

DROP TRIGGER IF EXISTS trg_sync_payroll_on_attendance ON public.attendance_records;
CREATE TRIGGER trg_sync_payroll_on_attendance
    AFTER INSERT OR UPDATE OR DELETE ON public.attendance_records
    FOR EACH ROW EXECUTE FUNCTION public.sync_payroll_on_attendance();

CREATE FUNCTION public.apply_student_rate_to_unpriced_sessions()
RETURNS TRIGGER
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
BEGIN
    UPDATE public.attendance_records att
    SET honor_amount = NULL
    WHERE att.student_id = NEW.student_id AND att.date >= NEW.effective_from
      AND (NEW.teacher_id IS NULL OR att.teacher_id = NEW.teacher_id)
      AND att.honor_amount IS NULL
      AND NOT EXISTS (
          SELECT 1 FROM public.payrolls p WHERE p.teacher_id = att.teacher_id
            AND p.period_month = to_char(att.date, 'YYYY-MM') AND p.status = 'Lunas'
      );

    RETURN NULL;
END;
$$;

CREATE TRIGGER trg_apply_student_rate_to_unpriced_sessions
    AFTER INSERT ON public.student_session_rates
    FOR EACH ROW EXECUTE FUNCTION public.apply_student_rate_to_unpriced_sessions();

REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON public.payrolls FROM PUBLIC, anon, authenticated;

CREATE FUNCTION public.set_session_payroll_status(
    target_teacher UUID, target_period TEXT, target_status public.payroll_status
)
RETURNS public.payrolls
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
    updated_payroll public.payrolls;
BEGIN
    IF NOT public.can_manage_session_honor() THEN
        RAISE EXCEPTION 'Anda tidak memiliki izin untuk mengubah status honor.' USING ERRCODE = '42501';
    END IF;
    IF target_period IS NULL OR target_period !~ '^[0-9]{4}-(0[1-9]|1[0-2])$' OR target_status IS NULL THEN
        RAISE EXCEPTION 'Periode dan status honor wajib valid.' USING ERRCODE = '22023';
    END IF;

    PERFORM public.recalculate_session_honor(target_teacher, (target_period || '-01')::date);
    SELECT * INTO STRICT updated_payroll FROM public.payrolls
    WHERE teacher_id = target_teacher AND period_month = target_period FOR UPDATE;

    IF updated_payroll.status = 'Lunas' THEN
        IF target_status = 'Lunas' THEN
            RETURN updated_payroll;
        END IF;
        RAISE EXCEPTION 'Rekap yang sudah lunas tidak dapat diubah.' USING ERRCODE = '22023';
    END IF;
    IF target_status = 'Lunas' AND updated_payroll.missing_rate_sessions > 0 THEN
        RAISE EXCEPTION 'Lengkapi tarif siswa untuk semua sesi valid sebelum melunasi rekap.' USING ERRCODE = '22023';
    END IF;

    UPDATE public.payrolls SET status = target_status,
        paid_at = CASE WHEN target_status = 'Lunas' THEN now() END
    WHERE id = updated_payroll.id
    RETURNING * INTO updated_payroll;

    RETURN updated_payroll;
END;
$$;

REVOKE ALL ON FUNCTION public.set_session_payroll_status(UUID, TEXT, public.payroll_status) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.set_session_payroll_status(UUID, TEXT, public.payroll_status) TO authenticated;

DO $$
DECLARE
    period RECORD;
BEGIN
    FOR period IN
        SELECT teacher_id, (period_month || '-01')::date AS month_start
        FROM public.payrolls
        WHERE status IS DISTINCT FROM 'Lunas'
          AND period_month ~ '^[0-9]{4}-(0[1-9]|1[0-2])$'
        UNION
        SELECT teacher_id, date_trunc('month', date::timestamp)::date
        FROM public.attendance_records
        WHERE status IN ('Valid', 'ManualVerified')
    LOOP
        PERFORM public.recalculate_session_honor(period.teacher_id, period.month_start);
    END LOOP;
END;
$$;

NOTIFY pgrst, 'reload schema';

COMMIT;
