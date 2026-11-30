ALTER TABLE public.student_session_rates
    DROP CONSTRAINT student_session_rates_check,
    ADD CONSTRAINT student_session_rates_optional_tuition_check
        CHECK (tuition_amount IS NULL OR (teacher_id IS NULL AND tuition_amount >= 0));
