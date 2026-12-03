-- Daily retention job (run by .github/workflows/maintenance.yml). Times are epoch milliseconds.

-- Unconfirmed sign-ups older than 30 days.
DELETE FROM leads WHERE status = 'pending' AND confirmed_at IS NULL AND created_at < (unixepoch() - 30 * 86400) * 1000;

-- Raw events older than 13 months; anonymous visitors not seen for 13 months.
DELETE FROM events WHERE ts < (unixepoch() - 395 * 86400) * 1000;
DELETE FROM visitors WHERE lead_id IS NULL AND last_seen < (unixepoch() - 395 * 86400) * 1000;

-- Expired rate-limit windows.
DELETE FROM rate_limits WHERE win < (unixepoch() - 86400) * 1000;
