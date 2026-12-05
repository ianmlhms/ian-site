# Applied-log for production SQL

Rule: every script that is pasted or run on production (project lvksqmgfwkfbblfsozfk) gets a line here, with the date and how it was verified.

| script | applied | verified by |
|---|---|---|
| scripts/security-fix-calls-v1.sql | 15 Nov 2026 | live comparison with pg_get_functiondef, 4 Dec 2026 |
| scripts/security-fix-chat-v1.sql | 15 Nov 2026 | live comparison, 4 Dec 2026 (optional re-code of old invite codes not done) |
| scripts/security-fix-scores-v1.sql | 15 Nov 2026 | live comparison, 4 Dec 2026 |
| scripts/security-fix-kart-flood-v1.sql | 15 Nov 2026 | live comparison, 4 Dec 2026 |
| scripts/security-fix-push-v1.sql | 15 Nov 2026 | live comparison, 4 Dec 2026 |
| scripts/security-fix-storage-v1.sql | 15 Nov 2026 | live comparison, 4 Dec 2026 |
| scripts/security-fix-signup-username-v1.sql | 15 Nov 2026 | live comparison, 4 Dec 2026 |
| scripts/security-fix-face-devices-v1.sql | 15 Nov 2026 | live comparison, 4 Dec 2026 |
| scripts/security-fix-face-v2.sql | 15 Nov 2026 | live comparison, 4 Dec 2026 |
| scripts/security-fix-misc-v1.sql | 15 Nov 2026 | live comparison, 4 Dec 2026 |
| scripts/security-fix-briefing-secret-v1.sql | 4 Dec 2026 | cron job has no inline secret, vault secret present, wrong secret gives 401 |
| scripts/security-fix-exam-files-v1.sql | 4 Dec 2026 | pg_policies shows the new with_check |
| scripts/security-fix-exams-update-v1.sql | 4 Dec 2026 | pg_policies shows the new with_check |
| scripts/security-fix-polls-ratelimit-v1.sql | 4 Dec 2026 | trigger polls_rate_limit enabled |
| scripts/wou-v1.sql | 5 Dec 2026 | new tables + functions + trigger wou_scores_server_only; scripts/wou/live_check.mjs all green; client score write as authenticated dropped (0 rows, rolled back); signed-in game writes the board (rolled back). Locations (330) loaded from the private WouAssDat/wou_locations.sql, not in the repo |
| scripts/wou-mapillary-v1.sql | 5 Dec 2026 | new wou_locations columns (source, ext_id, ext_seq, road, daily_ok, quality) + new wou_token/wou_round/wou_guess/wou_summary/wou_daily_set; scripts/wou/live_check.mjs all green with Mapillary + Panoramax rounds. 490 Mapillary places loaded from the private WouAssDat/mly_locations.sql; Panoramax road tags + cycle-path places switched off (active = false, none deleted) from WouAssDat/pmx_roads.sql + retire_cycle_paths.sql |
