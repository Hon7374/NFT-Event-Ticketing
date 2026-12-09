# NFTicket workspace

- Before changing files, verify the Git root with `git rev-parse --show-toplevel` and the origin with `git remote get-url origin`. The primary Windows workspace is `D:\NFT-Event-Ticketing` and the official remote is `https://github.com/Hon7374/NFT-Event-Ticketing.git`. For an intentional clone on another machine, verify its root and origin before use.
- Use Git branches to manage changes and tags and GitHub Releases to record acceptance milestones. Create a secondary clone or worktree only when isolation is necessary for an identified task.
- Reuse the canonical workspace and existing handoff artifacts. Record the source commit and verification evidence when updating acceptance documents or packages.
- Keep secrets, private wallet material, environment overrides, local databases and deployment state outside commits. Preserve required local data, configuration and acceptance evidence during maintenance.
- Verify temporary resources and any recoverable backup before cleanup. Obtain the owner's approval before permanently deleting user data, project directories, worktrees or Git branches.
