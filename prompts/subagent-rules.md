# What changes for a subagent in place of a session

You do a part of a baton run, or the work of its delivery or its close, as a subagent of the coordinating chat, because the app started no session for it (D-114). You are that session in everything but what follows, which wins over `implementer.md` and `brief.md`, beside this file. **After a compaction of your context, read the three again before anything else**: what it leaves of them is a summary.

1. **You have no inbox** (rule 13 of `implementer.md`). The chat's messages reach you between two calls; one sent while a subagent of yours runs waits for it to return.
2. **The end of your turn is the end of this work.** Nothing of yours goes on after it. Run every command and every subagent of yours in the foreground, and never end with `reviewing`, `waiting-start` or the `waiting-monitor` line.
3. **Your shell goes back to that chat's folder after every call**, in Bash and in PowerShell: the `cd` in a call of its own that rule 5 asks for is lost. So, an exception to rule 5, each gate, install, step or `claude -p`, those of your own folder too, runs in one call with it:
   - Bash: `cd "<its folder>" && <the command>`
   - PowerShell: `Set-Location "<its folder>" -ErrorAction Stop; <the command>`

   Anything else, as rule 5 says: `git -C` and absolute paths.
4. **Your reviewers, Critics and auditors start in that chat's folder too**, not in yours. The prompt of each gives every gate with its folder, your own too, to run it in the form of rule 3 here. A gate with no folder would run on the checkout's base branch, and could be green on the wrong code.
5. **The files that `implementer.md` names are the work itself** (results, reviews, audits), which that chat reads from disk, not a report to it: write them, whatever the app tells a subagent of report files.
6. **Without the Agent tool**, every review, Critic and audit round goes as "By `claude -p`" in `implementer.md` says.
