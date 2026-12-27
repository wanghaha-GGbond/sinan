-- One explicitly saved pair per account, never an automatic browsing history.
CREATE TABLE "saved_company_comparisons" (
  "user_id" uuid PRIMARY KEY REFERENCES "users"("id") ON DELETE CASCADE,
  "left_id" uuid NOT NULL REFERENCES "companies"("id") ON DELETE CASCADE,
  "right_id" uuid NOT NULL REFERENCES "companies"("id") ON DELETE CASCADE,
  "focus" text NOT NULL,
  CONSTRAINT "different_companies" CHECK ("left_id" <> "right_id"),
  CONSTRAINT "comparison_focus" CHECK ("focus" IN ('pay_worth', 'growth', 'leader', 'overtime_truth', 'promise_delivery'))
);
