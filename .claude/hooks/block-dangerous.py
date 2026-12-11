import json, re, sys
try:
    data=json.load(sys.stdin)
except Exception:
    sys.exit(0)
cmd=((data.get("tool_input") or {}).get("command") or "")
s=" ".join(cmd.lower().split())
patterns=[
 r"(^|\s)rm\s+-rf\s+/(?:\s|$)",
 r"(^|\s)git\s+push\b[^;&|]*\s(--force(?:-with-lease)?|-[a-z]*f[a-z]*)(?=[\s=;&|]|$)",
 r"(^|\s)git\s+reset\s+--hard\b",
 r"(^|\s)supabase\s+db\s+reset\b",
 r"(^|\s)drop\s+database\b",
 r"(^|\s)truncate\s+table\b",
]
prod=any(x in s for x in ["prod","production"]) and any(x in s for x in ["alembic downgrade","db reset","drop database","truncate table","rm -rf"])
if prod or any(re.search(p,s) for p in patterns):
    sys.stderr.write("Blocked by project safety policy. Destructive/force operations require explicit human review and a rollback plan.\n")
    sys.exit(2)
sys.exit(0)
