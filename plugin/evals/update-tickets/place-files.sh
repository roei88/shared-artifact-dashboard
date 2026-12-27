#!/usr/bin/env bash
set -eu
skill="$(cd "$(dirname "$0")/../../skills/shared-artifact-dashboard" && pwd)"
cp "$skill/assets/board.config.example.json" board.config.json
# the documents of assets/sample-data in the form db_list saves: one per line, with its version
cat > items.jsonl <<'END'
{"id": "s1", "data": {"num": 1, "type": "bug", "status": "new", "sev": 2, "owner": "dana", "pkg": "general", "source": "self", "release": "1.0", "title": "Login button does nothing on slow networks", "desc": "Repro: throttle to 3G, tap login.", "labels": [], "files": [], "archived": false, "reporters": 1, "note": "", "screen": "", "device": "", "due": "", "createdAt": "2026-01-10T09:00:00Z", "updatedAt": "2026-01-10T09:00:00Z", "createdBy": "Dana"}, "version": 1, "updatedAt": "2026-01-10T09:00:01Z"}
{"id": "s2", "data": {"num": 2, "type": "feedback", "status": "doing", "sev": 3, "owner": "omer", "pkg": "general", "source": "email", "release": "1.0", "title": "Users want a dark mode toggle", "desc": "", "labels": [], "files": [], "archived": false, "reporters": 1, "note": "", "screen": "", "device": "", "due": "", "createdAt": "2026-01-10T09:00:00Z", "updatedAt": "2026-01-10T09:00:00Z", "createdBy": "Dana"}, "version": 1, "updatedAt": "2026-01-10T09:00:01Z"}
{"id": "s3", "data": {"num": 3, "type": "task", "status": "fixed", "sev": 3, "owner": "dana", "pkg": "general", "source": "other", "release": "1.0", "title": "Update store screenshots", "desc": "", "labels": [], "files": [], "archived": false, "reporters": 1, "note": "", "screen": "", "device": "", "due": "", "createdAt": "2026-01-10T09:00:00Z", "updatedAt": "2026-01-10T09:00:00Z", "createdBy": "Dana"}, "version": 1, "updatedAt": "2026-01-10T09:00:01Z"}
{"id": "s4", "data": {"num": 4, "type": "request", "status": "new", "sev": 3, "owner": "omer", "pkg": "general", "source": "other", "release": "1.0", "title": "Decide the scope of version 1.1", "desc": "", "labels": [], "files": [], "archived": false, "reporters": 1, "note": "", "screen": "", "device": "", "due": "", "createdAt": "2026-01-10T09:00:00Z", "updatedAt": "2026-01-10T09:00:00Z", "createdBy": "Dana"}, "version": 1, "updatedAt": "2026-01-10T09:00:01Z"}
{"id": "s5", "data": {"num": 5, "type": "improvement", "status": "closed", "sev": 4, "owner": "dana", "pkg": "general", "source": "self", "release": "", "title": "Faster start screen", "desc": "", "labels": [], "files": [], "archived": false, "reporters": 1, "note": "", "screen": "", "device": "", "due": "", "createdAt": "2026-01-10T09:00:00Z", "updatedAt": "2026-01-10T09:00:00Z", "createdBy": "Dana"}, "version": 1, "updatedAt": "2026-01-10T09:00:01Z"}
END
cat > log.jsonl <<'END'
{"id": "l1", "data": {"at": "2026-01-10T09:00:00Z", "who": "Dana", "by": "", "col": "items", "itemId": "s1", "key": "PRJ-1", "title": "Login button does nothing on slow networks", "action": "Created", "details": "Bug · Release 1.0"}, "version": 1, "updatedAt": "2026-01-10T09:00:01Z"}
END
cat > releases.jsonl <<'END'
{"id": "0.9", "data": {"name": "0.9", "status": "released", "order": 1, "releasedAt": "2025-12-20", "targetDate": "", "build": "5", "notes": "", "createdAt": "2026-01-10T09:00:00Z", "updatedAt": "2026-01-10T09:00:00Z"}, "version": 1, "updatedAt": "2026-01-10T09:00:01Z"}
{"id": "1.0", "data": {"name": "1.0", "status": "active", "order": 2, "releasedAt": "", "targetDate": "2026-02-01", "build": "8", "notes": "", "createdAt": "2026-01-10T09:00:00Z", "updatedAt": "2026-01-10T09:00:00Z"}, "version": 1, "updatedAt": "2026-01-10T09:00:01Z"}
END
