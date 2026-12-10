-- ==========================================================================
-- AetherPMO Vendor Contacts (협력업체 담당자) Supabase DB Migration DDL
-- Target: AetherPMO-Personal / AetherPMO (Supabase Dashboard -> SQL Editor)
-- Safe & Idempotent: 기존 프로젝트 및 다른 테이블 데이터를 변경/삭제하지 않습니다.
-- ==========================================================================

BEGIN;

-- 1. vendor_contacts (협력업체 담당자) 테이블 생성
CREATE TABLE IF NOT EXISTS public.vendor_contacts (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    category TEXT NOT NULL DEFAULT '협력사',
    company TEXT NOT NULL CHECK (char_length(trim(company)) > 0),
    name TEXT NOT NULL CHECK (char_length(trim(name)) > 0),
    job_role TEXT NOT NULL DEFAULT '',
    department TEXT NOT NULL DEFAULT '',
    position TEXT NOT NULL DEFAULT '',
    phone TEXT NOT NULL DEFAULT '',
    email TEXT NOT NULL DEFAULT '',
    -- AetherPMO-Personal의 public.projects.id는 VARCHAR(255)이므로 교차 타입 FK 오류 방지를 위해 TEXT 사용
    project_id TEXT,
    project_name TEXT NOT NULL DEFAULT '',
    status TEXT NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE', 'STANDBY', 'CLOSED')),
    remarks TEXT NOT NULL DEFAULT '',
    created_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
    updated_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 2. 기존 테이블이 이미 존재하는 경우 누락 컬럼 및 제약조건 보완
ALTER TABLE public.vendor_contacts ADD COLUMN IF NOT EXISTS category TEXT NOT NULL DEFAULT '협력사';
ALTER TABLE public.vendor_contacts ADD COLUMN IF NOT EXISTS company TEXT;
ALTER TABLE public.vendor_contacts ADD COLUMN IF NOT EXISTS name TEXT;
ALTER TABLE public.vendor_contacts ADD COLUMN IF NOT EXISTS job_role TEXT NOT NULL DEFAULT '';
ALTER TABLE public.vendor_contacts ADD COLUMN IF NOT EXISTS department TEXT NOT NULL DEFAULT '';
ALTER TABLE public.vendor_contacts ADD COLUMN IF NOT EXISTS position TEXT NOT NULL DEFAULT '';
ALTER TABLE public.vendor_contacts ADD COLUMN IF NOT EXISTS phone TEXT NOT NULL DEFAULT '';
ALTER TABLE public.vendor_contacts ADD COLUMN IF NOT EXISTS email TEXT NOT NULL DEFAULT '';
ALTER TABLE public.vendor_contacts ADD COLUMN IF NOT EXISTS project_id TEXT;
ALTER TABLE public.vendor_contacts ADD COLUMN IF NOT EXISTS project_name TEXT NOT NULL DEFAULT '';
ALTER TABLE public.vendor_contacts ADD COLUMN IF NOT EXISTS status TEXT NOT NULL DEFAULT 'ACTIVE';
ALTER TABLE public.vendor_contacts ADD COLUMN IF NOT EXISTS remarks TEXT NOT NULL DEFAULT '';
ALTER TABLE public.vendor_contacts ADD COLUMN IF NOT EXISTS created_by UUID REFERENCES auth.users(id) ON DELETE SET NULL;
ALTER TABLE public.vendor_contacts ADD COLUMN IF NOT EXISTS updated_by UUID REFERENCES auth.users(id) ON DELETE SET NULL;
ALTER TABLE public.vendor_contacts ADD COLUMN IF NOT EXISTS created_at TIMESTAMPTZ NOT NULL DEFAULT NOW();
ALTER TABLE public.vendor_contacts ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW();

ALTER TABLE public.vendor_contacts DROP CONSTRAINT IF EXISTS vendor_contacts_status_check;
ALTER TABLE public.vendor_contacts ADD CONSTRAINT vendor_contacts_status_check
    CHECK (status IN ('ACTIVE', 'STANDBY', 'CLOSED'));

-- 3. 조회 성능 및 중복 방지 인덱스
CREATE INDEX IF NOT EXISTS idx_vendor_contacts_company ON public.vendor_contacts (company);
CREATE INDEX IF NOT EXISTS idx_vendor_contacts_category ON public.vendor_contacts (category);
CREATE INDEX IF NOT EXISTS idx_vendor_contacts_status ON public.vendor_contacts (status);
CREATE INDEX IF NOT EXISTS idx_vendor_contacts_project_id ON public.vendor_contacts (project_id);

-- 동일 업체명 + 담당자명 + 연락처(숫자 기준) 중복 등록 방지 인덱스
CREATE UNIQUE INDEX IF NOT EXISTS uq_vendor_contacts_identity
    ON public.vendor_contacts (
        LOWER(TRIM(company)),
        LOWER(TRIM(name)),
        REGEXP_REPLACE(COALESCE(phone, ''), '[^0-9]', '', 'g')
    )
    WHERE REGEXP_REPLACE(COALESCE(phone, ''), '[^0-9]', '', 'g') <> '';

-- 4. updated_at 자동 갱신 트리거 (search_path 고정)
CREATE OR REPLACE FUNCTION public.fn_update_vendor_contacts_timestamp()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
    NEW.updated_at = pg_catalog.now();
    RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.fn_update_vendor_contacts_timestamp() FROM PUBLIC, anon;

DROP TRIGGER IF EXISTS tr_vendor_contacts_updated_at ON public.vendor_contacts;
CREATE TRIGGER tr_vendor_contacts_updated_at
    BEFORE UPDATE ON public.vendor_contacts
    FOR EACH ROW EXECUTE FUNCTION public.fn_update_vendor_contacts_timestamp();

-- 5. RLS 활성화 및 최소 권한 정책 설정
-- - 익명 사용자(anon, PUBLIC) 완전 차단
-- - viewer, 미등록 프로필, 비활성/정지 계정(account_status != 'active') 조회 및 쓰기 차단
-- - 5대 정규화 역할(admin, manager, pm, worker) 및 레거시 역할(SYS_ADMIN, EXEC_ADMIN, PM, PL, DEV, QA, WORKER) 모두 호환
-- - profiles.account_status 컬럼이 없는 AetherPMO-Personal 스키마에서도 to_jsonb(pr)->>'account_status'로 안전하게 평가
ALTER TABLE public.vendor_contacts ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "vendor_contacts_select_authenticated" ON public.vendor_contacts;
CREATE POLICY "vendor_contacts_select_authenticated" ON public.vendor_contacts
    FOR SELECT TO authenticated
    USING (
        EXISTS (
            SELECT 1 FROM public.profiles pr
            WHERE pr.id = (SELECT auth.uid())
              AND LOWER(COALESCE(pr.role, '')) IN (
                  'admin', 'manager', 'pm', 'worker',
                  'sys_admin', 'exec_admin', 'pl', 'dev', 'qa', 'member'
              )
              AND COALESCE(LOWER(to_jsonb(pr)->>'account_status'), 'active') = 'active'
        )
    );

DROP POLICY IF EXISTS "vendor_contacts_insert_authenticated" ON public.vendor_contacts;
CREATE POLICY "vendor_contacts_insert_authenticated" ON public.vendor_contacts
    FOR INSERT TO authenticated
    WITH CHECK (
        (created_by IS NULL OR created_by = (SELECT auth.uid()))
        AND (updated_by IS NULL OR updated_by = (SELECT auth.uid()))
        AND EXISTS (
            SELECT 1 FROM public.profiles pr
            WHERE pr.id = (SELECT auth.uid())
              AND LOWER(COALESCE(pr.role, '')) IN (
                  'admin', 'manager', 'pm', 'worker',
                  'sys_admin', 'exec_admin', 'pl', 'dev', 'qa', 'member'
              )
              AND COALESCE(LOWER(to_jsonb(pr)->>'account_status'), 'active') = 'active'
        )
    );

DROP POLICY IF EXISTS "vendor_contacts_update_authenticated" ON public.vendor_contacts;
CREATE POLICY "vendor_contacts_update_authenticated" ON public.vendor_contacts
    FOR UPDATE TO authenticated
    USING (
        EXISTS (
            SELECT 1 FROM public.profiles pr
            WHERE pr.id = (SELECT auth.uid())
              AND LOWER(COALESCE(pr.role, '')) IN (
                  'admin', 'manager', 'pm', 'worker',
                  'sys_admin', 'exec_admin', 'pl', 'dev', 'qa', 'member'
              )
              AND COALESCE(LOWER(to_jsonb(pr)->>'account_status'), 'active') = 'active'
        )
    )
    WITH CHECK (
        (updated_by IS NULL OR updated_by = (SELECT auth.uid()))
        AND EXISTS (
            SELECT 1 FROM public.profiles pr
            WHERE pr.id = (SELECT auth.uid())
              AND LOWER(COALESCE(pr.role, '')) IN (
                  'admin', 'manager', 'pm', 'worker',
                  'sys_admin', 'exec_admin', 'pl', 'dev', 'qa', 'member'
              )
              AND COALESCE(LOWER(to_jsonb(pr)->>'account_status'), 'active') = 'active'
        )
    );

DROP POLICY IF EXISTS "vendor_contacts_delete_authenticated" ON public.vendor_contacts;
CREATE POLICY "vendor_contacts_delete_authenticated" ON public.vendor_contacts
    FOR DELETE TO authenticated
    USING (
        EXISTS (
            SELECT 1 FROM public.profiles pr
            WHERE pr.id = (SELECT auth.uid())
              AND LOWER(COALESCE(pr.role, '')) IN (
                  'admin', 'manager', 'pm', 'worker',
                  'sys_admin', 'exec_admin', 'pl', 'dev', 'qa', 'member'
              )
              AND COALESCE(LOWER(to_jsonb(pr)->>'account_status'), 'active') = 'active'
        )
    );

-- 6. 권한 회수 및 최소 권한 부여 (anon / PUBLIC 완전 차단)
REVOKE ALL ON TABLE public.vendor_contacts FROM PUBLIC, anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.vendor_contacts TO authenticated;
GRANT ALL ON TABLE public.vendor_contacts TO service_role;

COMMIT;
