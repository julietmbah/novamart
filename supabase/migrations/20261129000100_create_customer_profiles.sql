BEGIN;

-- =============================================
-- NovaMart: Customer Profiles
-- =============================================

-- 1. Create the customer profiles table

CREATE TABLE public.profiles (
    id UUID PRIMARY KEY
        REFERENCES auth.users(id) ON DELETE CASCADE,

    full_name TEXT NOT NULL DEFAULT ''
        CHECK (char_length(full_name) <= 120),

    phone TEXT
        CHECK (char_length(phone) <= 32),

    avatar_url TEXT
        CHECK (char_length(avatar_url) <= 2048),

    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),

    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);


-- =============================================
-- 2. Enable Row Level Security
-- =============================================

ALTER TABLE public.profiles
ENABLE ROW LEVEL SECURITY;


-- =============================================
-- 3. Configure database permissions
-- =============================================

REVOKE ALL ON TABLE public.profiles
FROM PUBLIC, anon, authenticated;

GRANT SELECT ON TABLE public.profiles
TO authenticated;

GRANT UPDATE (full_name, phone, avatar_url)
ON TABLE public.profiles
TO authenticated;


-- =============================================
-- 4. Allow customers to read their own profile
-- =============================================

CREATE POLICY "Customers can read own profile"
ON public.profiles
FOR SELECT
TO authenticated
USING (
    (SELECT auth.uid()) = id
);


-- =============================================
-- 5. Allow customers to update their own profile
-- =============================================

CREATE POLICY "Customers can update own profile"
ON public.profiles
FOR UPDATE
TO authenticated
USING (
    (SELECT auth.uid()) = id
)
WITH CHECK (
    (SELECT auth.uid()) = id
);


-- =============================================
-- 6. Create a private schema for internal functions
-- =============================================

CREATE SCHEMA IF NOT EXISTS private;

REVOKE ALL ON SCHEMA private
FROM PUBLIC, anon, authenticated;


-- =============================================
-- 7. Automatically update the updated_at column
-- =============================================

CREATE FUNCTION private.set_profile_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
    NEW.updated_at := now();

    RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION private.set_profile_updated_at()
FROM PUBLIC, anon, authenticated;

CREATE TRIGGER profiles_set_updated_at
BEFORE UPDATE ON public.profiles
FOR EACH ROW
EXECUTE FUNCTION private.set_profile_updated_at();


-- =============================================
-- 8. Automatically create a customer profile
-- =============================================

CREATE FUNCTION private.handle_new_customer()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
    INSERT INTO public.profiles (
        id,
        full_name
    )
    VALUES (
        NEW.id,
        CASE
            WHEN jsonb_typeof(
                NEW.raw_user_meta_data -> 'full_name'
            ) = 'string'
            THEN left(
                trim(
                    NEW.raw_user_meta_data ->> 'full_name'
                ),
                120
            )
            ELSE ''
        END
    );

    RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION private.handle_new_customer()
FROM PUBLIC, anon, authenticated;


-- =============================================
-- 9. Connect Supabase Auth to customer profiles
-- =============================================

CREATE TRIGGER on_novamart_customer_created
AFTER INSERT ON auth.users
FOR EACH ROW
EXECUTE FUNCTION private.handle_new_customer();


-- =============================================
-- 10. Database documentation
-- =============================================

COMMENT ON TABLE public.profiles IS
'NovaMart customer profile information linked to Supabase Auth.';

COMMENT ON COLUMN public.profiles.id IS
'Unique customer identifier linked to auth.users.id.';

COMMENT ON COLUMN public.profiles.full_name IS
'Customer display name.';

COMMENT ON COLUMN public.profiles.phone IS
'Optional customer contact number.';

COMMENT ON COLUMN public.profiles.avatar_url IS
'Optional customer profile image URL.';

COMMIT;