"""A short run that deliberately reports FAKE secrets, to show that none of them reach the office.

Run:  python examples/redaction_demo.py
Then open the office, pick "Redaction Check" and select the Deploy Agent: the command, headers, database URL and
prompt are shown with [REDACTED:<kind>] in place of each secret.

To check that the office itself redacts (not only this SDK), turn redaction off in the sending app and run it again:
    AKSHAUHINI_REDACT=0 python examples/redaction_demo.py        (PowerShell: $env:AKSHAUHINI_REDACT="0")
The stored events are still redacted, because the office redacts again before writing to its database.
"""
import time

import akshauhini

FAKE_KEY = "sk-ant-api03-" + "FAKEdemoKEY0123456789" * 2      # not a real key
FAKE_GITHUB = "ghp_" + "FAKEdemoTOKENabcdefghijklmnopqrstuvwx"

office = akshauhini.init("redaction-check", "Redaction Check", version="demo", capture_content=True,
                         agents=[{"agent_id": "deployer", "name": "Deploy Agent", "role": "engineer", "department": "Engineering"}])

with office.operation("tool.call", "deployer", tool="shell",
                      command=f"export ANTHROPIC_API_KEY={FAKE_KEY} && gh auth login --with-token {FAKE_GITHUB}",
                      headers={"Authorization": f"Bearer {FAKE_KEY}", "Content-Type": "application/json"},
                      database_url="postgres://admin:FakePassw0rd@db.internal:5432/prod"):
    time.sleep(1)
with office.llm("deployer", "claude-sonnet-5-5", prompt=f"My password=FakePassw0rd123, deploy with key {FAKE_KEY}") as call:
    time.sleep(1)
    call.update(response="Deployed. Token used: " + FAKE_GITHUB, input_tokens=120, output_tokens=8)
office.finish()
print(f"Recorded run {office.run_id}. Open Redaction Check in the office to see what was stored.")
