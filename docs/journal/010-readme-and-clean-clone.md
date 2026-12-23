# 010 · 23 December 2026, IST · README and fresh clone test

**Goal** — Write the README the brief asks for, and prove that a reviewer can run the project from it.

**Changes** — `README.md` covers the five points in the brief: running locally, decisions and trade-offs, AI tool use, assumptions, and known gaps. It has one screenshot, made with sample data.

**Proof** — Cloned the repository into an empty folder and followed the README exactly, with no AI keys and no admin password. The install, database, build and start steps worked. In that clone, 248 API unit, 91 integration, 20 web unit and 28 browser tests passed, as did lint, types and formatting. Development mode also started. Without keys, the chat said it was unavailable, a scenario still saved, and the lender rules page was read-only.

**Release** — PR #7, the client PDF, went live and passed its checks on the site.

**Not tested** — The setup steps on Windows or macOS.

**Decision** — The evaluation table shows every run, including the two that scored 25/26. The final 26/26 alone would mislead, because the code was changed after seeing the earlier misses.

## For you to learn

The README speaks in your voice. Read the sections on AI tools and decisions closely, and change anything that is not how you would explain it. Reviewers will ask about those lines.

**Quick question to rehearse** — "Which evaluation result should I trust?" Answer: the first 25/26 on held-out questions. After that, the questions had influenced the code.

**For the next AI** — Run the fresh clone test again if setup steps, ports or environment variables change. A working folder can hide a missing file or setting.

**AI use** — Claude Code wrote the README and this entry, and ran the test. The owner's review is pending.

**Next** — Final code and security review, then the release check and the video script.
