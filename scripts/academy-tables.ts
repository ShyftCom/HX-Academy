/**
 * Physical table names (@@map) of the academy-owned models. Grows wave by
 * wave; keep in step with ACADEMY_SCOPED_MODELS.
 */
export const ACADEMY_TABLES = [
  // Wave A — CRM
  "lead_statuses",
  "leads",
  "lead_activities",
  "lead_notes",
  "meetings",
  // Wave B — academy, revenue, venues, summer camp
  "stations",
  "station_staff",
  "players",
  "subscription_plans",
  "subscriptions",
  "payments",
  "payment_proof_files",
  "location_schedules",
  "programme_schedules",
  "summer_camp_sessions",
  "summer_camp_players",
  "summer_camp_documents",
  "summer_camp_plans",
  // Wave C — finance and HR
  "charge_categories",
  "charges",
  "staff_profiles",
  "attendance",
  "leave_requests",
  "payroll",
  // Wave D — orders, affiliates, tickets, logs, application data
  "orders",
  "order_items",
  "website_orders",
  "website_order_items",
  "affiliates",
  "affiliate_referrals",
  "affiliate_earnings",
  "affiliate_withdrawals",
  "tickets",
  "ticket_comments",
  "activity_logs",
  "application_files",
  "survey_answers",
  // FIFA cards (request 08)
  "fifa_evaluations",
  "fifa_tests",
];
