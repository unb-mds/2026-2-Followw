-- Em bancos existentes, pare a API antiga e aguarde os jobs terminarem.
-- Execute este script uma vez, depois rode db-init e suba a nova API.
BEGIN;
CREATE TYPE transcript_status AS ENUM ('CUMP', 'DISP');
ALTER TABLE user_completed_subjects
    ADD COLUMN status transcript_status,
    ADD COLUMN grade classroom_grade;
UPDATE user_completed_subjects SET status = 'CUMP';
ALTER TABLE user_completed_subjects ALTER COLUMN status SET NOT NULL;
UPDATE users SET transcript_synced_at = NULL, curriculum_id = NULL
WHERE transcript_synced_at IS NOT NULL OR curriculum_id IS NOT NULL;
COMMIT;
