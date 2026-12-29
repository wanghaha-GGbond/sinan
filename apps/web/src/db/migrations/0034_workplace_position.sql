-- Existing approvals cover employment only. A title requires a new, reviewed application.
ALTER TABLE workplace_passes ADD COLUMN position text
  CHECK (position IS NULL OR (
    status IN ('pending', 'verified') AND char_length(btrim(position)) BETWEEN 2 AND 40
  ));
