-- ====================================================================
-- Ideal Healthcare Staffing - Staff login rate limiting
-- Safe to run more than once.
-- ====================================================================

-- Keys are one-way hashes of "account + network address"; no emails, passwords
-- or addresses are stored.
CREATE TABLE IF NOT EXISTS public.login_attempts (
    key TEXT PRIMARY KEY,
    attempts INTEGER NOT NULL DEFAULT 0,
    window_started_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now()
);

ALTER TABLE public.login_attempts ENABLE ROW LEVEL SECURITY;

-- Counts one attempt and reports whether it is still within the limit. Counting and
-- checking happen in a single statement, so parallel requests cannot slip past it.
CREATE OR REPLACE FUNCTION public.take_login_attempt(p_key TEXT, p_limit INTEGER, p_window_seconds INTEGER)
RETURNS BOOLEAN
LANGUAGE plpgsql
SET search_path = ''
AS $$
DECLARE
    v_attempts INTEGER;
BEGIN
    DELETE FROM public.login_attempts WHERE window_started_at < now() - interval '1 day';

    INSERT INTO public.login_attempts AS l (key, attempts, window_started_at)
    VALUES (p_key, 1, now())
    ON CONFLICT (key) DO UPDATE SET
        attempts = CASE
            WHEN l.window_started_at < now() - make_interval(secs => p_window_seconds) THEN 1
            ELSE l.attempts + 1
        END,
        window_started_at = CASE
            WHEN l.window_started_at < now() - make_interval(secs => p_window_seconds) THEN now()
            ELSE l.window_started_at
        END
    RETURNING l.attempts INTO v_attempts;

    RETURN v_attempts <= p_limit;
END;
$$;

-- Server only: the public must not be able to read or use up anyone's attempts.
REVOKE ALL ON TABLE public.login_attempts FROM anon, authenticated;
REVOKE ALL ON FUNCTION public.take_login_attempt(TEXT, INTEGER, INTEGER) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.take_login_attempt(TEXT, INTEGER, INTEGER) TO service_role;

-- Make the API pick up the changes straight away.
NOTIFY pgrst, 'reload schema';
