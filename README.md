# Hcl-learning-hub
The **HCL Software Learning Hub** brings together technology, process, and product learning for support engineers. Learners explore technical concepts, support procedures, and HCL Software products through practical scenarios, courses, curated resources, and personal learning paths.

The Course Hub shows **Live** and **Coming Soon** courses by default. Toggle either status off to hide those cards; selecting only Live gives learners a live-only catalog. Coming Soon courses remain unavailable to open or add to a learning path even when shown.

The first-time onboarding walkthrough introduces these three learning areas, scenario-based practice, personal learning paths, and learning at your own pace. It does not promote XP, levels, badges, or leaderboard competition; existing scoring and progress features are unchanged.

## Current project overview

- Frontend: `React 18 + Vite + TailwindCSS + React Router`
- Backend API: `Node + tsx watch` from `server/src/index.ts`
- Dev server: Vite on `5173` by default
- API server: `4000`
- Shared DB-backed course system for AI Quest, DevOps Loop, and custom courses

Continuous learning plays quest resources in sequence, with each quest's quiz available afterward. Slides and standalone scenarios remain available in individual quest lessons, but are not included in the continuous-learning resource list.
After the final question in an individual quest quiz, **Return to Course** opens that course's overview; **Next Quest** opens the following quest's lesson when one exists.

Learning Paths **Back** goes directly to the Course Hub rather than revisiting the editor. The path editor's **Done** action is offset from the bottom-right Help control.

Each course can have one Lab, managed with **Add Lab** beside **Add Quest** in the course editor. Edit its title, description, estimated duration, difficulty, overview, objectives, setup, completion instructions, and ordered tasks. **Add Task** adds one task at a time; tasks can be edited, removed, or moved up/down. Instructions are plain text with preserved line breaks, not HTML or Markdown. Save before using **Preview saved Lab**.

Enable the Lab when ready to publish it on a Live course. The course's Lab button appears before **Practice All Quests** and opens `/c/:slug/lab`, with setup and launch controls, central instructions, and task navigation. Disabled Labs remain Coming Soon; editors can preview them. **Start Lab** opens the saved HTTPS URL in a new tab (default: `https://ccsdevopssupport.prod.hclpnp.com/`). The Hub does not provision environments, expose credentials, run a countdown, or automatically grade tasks. Labs do not affect course completion.

Migration `20261204090000_course_lab_instructions` adds an editable DevOps Loop sample. It preserves existing Lab fields and publication state, adding only missing sample fields; a new sample is unpublished until enabled in the editor. Other courses are unchanged. Existing three-field Lab configurations remain compatible and gain empty instructions/tasks plus the default launch URL when loaded.

Quest edits preserve existing non-playable video/search-result URLs when those resource URLs and types are unchanged. New or modified video resources require a direct playable URL; use the **Link** resource type for a YouTube search page instead of expecting inline video playback.

Quest playback uses the resource URL saved in the editor; resource titles never substitute a different video. New quests without authored resources start with a replaceable Google Drive course video. Migration `20261203000000_replace_legacy_video_search_resources` replaces existing non-playable YouTube search-result resources (including module fallbacks) with that same video, while preserving all manually configured playable links and quest content. Apply migrations with `npm run prisma:deploy --prefix server` before starting an updated backend.

Migration `20261203100000_update_placeholder_video` replaces the previous default Drive video with `https://drive.google.com/file/d/10z3oG3SImwqMedaqB2M9VzppYF9CHPxB/view?usp=drive_link` only where both the old placeholder URL and its placeholder label still match. Authored resource links are preserved.

Learner AI Help/Tutor panels do not show model names or answer-depth controls; the server's balanced answer depth and administrator-selected model/output budget remain unchanged. The panel shows elapsed wait time and the response time for each answer. The API records per-query timings (including errors, model load, prompt evaluation, generation, and token count when Ollama reports them) in `data/ai-query-timings.jsonl` and the API log, without saving question/answer text. Chat keeps models resident for 30 minutes and reuses validated model capabilities for up to 60 seconds; saving provider configuration always revalidates. These reduce cold-start/metadata overhead, but CPU/GPU speed, available memory, model size, and concurrent requests still determine inference latency. No guaranteed response-time reduction is assumed.

DB-backed course progress is shared between continuous learning, individual quests, Course Home, and My Learning. Each unique quest resource and each quiz question counts as one completion unit; slides/scenarios are optional. Use **Next resource** / **Complete resource** (or finish a native video) to complete a resource. Quiz questions count only when answered correctly, and 100% requires every resource and quiz question. Revisits do not award extra progress or XP. Existing continuous-session resource checkmarks are imported; bookmarks are account-scoped, and progress synchronizes to the signed-in account on the API. Sync failures show a retry notice and retain local progress.

Before running this version, apply `npm run prisma:deploy --prefix server` and regenerate the Prisma client with `npm run prisma:generate --prefix server`. The learning-progress migration adds completion arrays to existing progress rows without removing quiz results.

## TLS certificates

For CSR generation, CA portal submission, chain validation, Kubernetes/Traefik Secrets, Docker/Podman nginx, Compose, on-premises proxies, and localhost development, follow the [TLS Certificate Runbook](TLS_CERTIFICATE_RUNBOOK.md).

## Roles and access model

The Learning Hub uses a mix of **platform roles** and **course-scoped editing permissions**.

### Platform roles

| Role | Purpose | Main access |
|---|---|---|
| **Administrator** | Full platform owner | User administration, course creation/deletion/reorder, moderator assignment, deployment controls, platform configuration, learner/manager visibility |
| **Manager** | Team progress owner | Learner Tracker access, subordinate/learner visibility, team progress review, manager workflows |
| **Learner** | Primary end user | Course Hub access, learning paths, quests, quizzes, results, avatar editing, personal progress, badges, AI Tutor/Help where enabled |
| **Course Moderator** | Course editor for assigned courses | `MODERATOR` platform role; editing still requires a **course-level permission** assigned by an administrator for each selected DB-backed course |

### App-specific Okta groups / roles

Use these exact names in the Okta `groups` or `roles` array claim:

| App role name | Stored role | Access |
|---|---|---|
| `hcl-learning-hub:learner` | `USER` | Personal learning, progress, learning paths, course catalog |
| `hcl-learning-hub:course-moderator` | `MODERATOR` | Learner access; edit only explicitly assigned courses |
| `hcl-learning-hub:manager` | `MANAGER` | Learner access plus assigned-team tracking |
| `hcl-learning-hub:admin` | `ADMIN` | Full Learning Hub administration |

These are Learning Hub roles, not Okta or Keycloak realm-management permissions. Role names are matched exactly after trimming and case normalization; unrelated groups containing "admin" or "manager" do not grant privileges. Exact legacy names `admin`, `admins`, `manager`, `managers`, `user`, `users`, and `learner` remain supported. The highest matching role is used, and existing higher roles are preserved on login. Administrators can change roles through the user table. Configure Okta to include the assigned app groups/roles in the login claims; creating a role in the app does not create an Okta group.

The Okta Users page includes a role reference and a Course Moderator selector/filter. Assign course editors separately in the course editor; existing per-course assignments for learners and managers remain valid.

Before starting the updated backend on a deployment, apply the new enum migration with `npm run prisma:deploy --prefix server`, then generate the client with `npm run prisma:generate --prefix server` and build the backend. This migration adds `MODERATOR` without modifying existing users.

### Functional access by role

#### Administrator

- Can open the administration area and manage users.
- Can create, update, reorder, and delete database-backed courses.
- Can assign or remove course moderators for individual courses.
- Can edit any course, regardless of moderator assignment.
- Can manage platform configuration such as deployment-related administration and course settings.
- Can view learner progress across the platform.

#### Manager

- Can open the Learner Tracker.
- Can review the learning progress of assigned learners and team members.
- Can use manager-related workflows for subordinate visibility and reporting.
- On first Okta login, an existing manager record is matched by email (case-insensitive) and linked to the Okta identity without changing its ID, role, or learner assignments. Okta first/last-name claims refresh the display name and the source becomes **Okta**. Later learner logins do not replace a manager's name with an email-only placeholder. Missing/invalid login emails and conflicting Okta identities are rejected.

- Cannot perform full platform administration unless also granted administrator access.

Manager placeholders initially show the email because a learner's manager claim may contain no name or Okta subject. With an Okta API token configured in **Authentication Realm**, login fetches `/api/v1/users/{manager-email}` to resolve the manager's first/last names and Okta ID. **Sync Managers from Okta** now also updates those profile fields and marks the resolved manager as Okta-sourced, preserving the manager's local record ID and assignments. The API token needs permission to read the relevant Okta directory users. Without directory access, the manager's own login refreshes the profile from `openid profile email` claims. Failed directory lookups are logged and retain the email-based assignment; identity conflicts are rejected rather than relinked.

Verify account linking, profile sync, and role mapping with `npm run test:auth --prefix server`.

#### Learner

- Can sign in, create/edit an avatar, and use the Course Hub.
- Can see courses marked **Coming soon** in the catalog, including search/category filtering. Upcoming courses cannot be opened or added to a learning path until published.
- Can open course pages, learning paths, learning content, quizzes, and results.
- Can earn XP, badges, and course progress.
- Can access personal learning experiences such as Help Session, AI Tutor, and personal learning paths where available.
- Cannot access administration-only controls.

#### Moderator

- `MODERATOR` is a platform role identifying a course moderator; it does not grant blanket editing access.
- A moderator is typically an existing learner, manager, or administrator who is granted edit rights for one or more specific courses.
- Can edit only the courses assigned to them by an administrator.
- Can update course structure/content for those assigned courses, including quest-related authoring flows.
- Cannot create/delete every course or manage users unless they also have administrator access.

## Course categories

Database-backed courses use two normalized category values:

| Category | What it means | Typical examples |
|---|---|---|
| `technology` | Technical product, platform, engineering, tooling, or architecture content | AI, DevOps, Kubernetes, cloud platforms, APIs, observability |
| `product` | Product-specific enablement focused on features, capabilities, workflows, and business usage | HCL product training, product walkthroughs, product specialist tracks |

Process documents are managed in their own Administration library and are not course-category entries. Legacy courses marked `process` are normalized to `technology`; new course writes accept only `product` or `technology`. If no category is provided, the runtime defaults to `technology`.

Process document access is scoped by team independently of global Hub roles. Migration `20261204110000_seed_process_teams_and_scope_documents` creates `DevOps Deploy (UrbanCode)`, `DevOps Test (Testing)`, and `DevOps CCM`, and assigns all existing process documents to DevOps Deploy. New documents must be assigned to exactly one team before saving; global process documents are not supported. Restricted documents remain admin-only. Deleting a team removes its memberships and leaves its documents unassigned/admin-only.

Administrators can add learners to multiple teams manually in Administration → Process. Okta group mapping is optional: when configured with an exact group value from the `groups` claim, memberships sync at sign-in, and Okta-sourced membership changes take effect at the next sign-in. Manual memberships are preserved during Okta sync. Global roles (`ADMIN`, `MANAGER`, `MODERATOR`, `USER`) govern platform capabilities and are not derived from team names. Team filters are enforced by the process-document API and AI Help retrieval; hiding a card in the browser is not the security boundary. Google Drive applies its own ACL when a learner opens a document link. The optional folder ID is metadata only; automatic Drive import/sync is not implemented.

## Course entry actions

Course home pages present `View Path` for the course roadmap. The quest-page controls place `Practice All Quests` before the emphasized `Start Learning` action; `Start Learning` opens the continuous learning session.

## Minimum system requirements

These apply to the server that hosts the Learning Hub (Docker/Podman host). The
installers in `packaging/` verify every one of them before changing anything.

| Resource | Minimum | Recommended | With local Ollama AI Tutor |
|---|---|---|---|
| CPU | 2 vCPU (x86_64) | 4 vCPU | 8 vCPU |
| RAM | 4 GB | 8 GB | 16 GB |
| Free disk | 20 GB | 50 GB | 50 GB + ~10 GB per model |
| GPU | not required | not required | optional, speeds up inference |

### Supported operating systems

| Platform | Versions | Container runtime |
|---|---|---|
| RHEL / Rocky / AlmaLinux | 8, 9 | Podman 4.x+ or Docker 24+ |
| CentOS Stream | 9 | Podman 4.x+ or Docker 24+ |
| Ubuntu | 22.04 LTS, 24.04 LTS | Docker 24+ or Podman 4.x+ |
| Debian | 12 | Docker 24+ or Podman 4.x+ |
| Windows 10 Pro / Enterprise | 21H2+ (build 19044+) | Docker Desktop 4.x (WSL2) |
| Windows 11 Pro / Enterprise | all supported builds | Docker Desktop 4.x (WSL2) |
| Windows Server | 2019, 2022 (build 17763+) | Docker Desktop / Docker Engine |

Windows hosts need hardware virtualization enabled in the BIOS and either WSL2
or Hyper-V available.

### Ports

| Port | Exposure | Purpose |
|---|---|---|
| `30080/tcp` | inbound, open to users | Web UI (nginx) — change with `--port` / `-Port` |
| `4000/tcp` | internal container network only | Express API |
| `5432/tcp` | internal container network only | PostgreSQL — **never expose externally** |

Roughly 2.5 GB of the disk budget is the container images; the rest is the
PostgreSQL volume, uploaded avatars and logs.

## Internet-connected installation

There are two ways to install on a VM that has internet access:

| Option | Entry point | Result |
|---|---|---|
| **Containers** | `bash deploy/install.sh --mode containers` | Builds local Podman/Docker images, restores the latest install dump, and runs the Hub as VM containers |
| **Kubernetes** | `bash deploy/install.sh --mode kubernetes` | Builds local images, imports them into k3s, restores the latest install dump, and deploys the Hub as Kubernetes workloads |

Both are separate from the air-gap bundle flow further below. Do not use either
build-from-source path on a host without internet.

The installer is now a mode-selection wrapper. It dispatches to
`deploy/install-containers.sh` or `deploy/install-kubernetes.sh` instead of
embedding the full worker logic in one script.

### Running from source on Windows

The repository now includes Windows source-deployment scripts in `deploy/*.ps1`
with `deploy/*.cmd` launchers so you can run the same install, start, stop,
sync and upgrade lifecycle on a Windows machine.

Run the installer from an elevated PowerShell or Command Prompt in the cloned
repository root:

```powershell
deploy\install.cmd -DatabaseUrl postgresql://hcluser:password@127.0.0.1:5432/hclhub
```

Useful options:

```powershell
deploy\install.cmd -ServerHost laptop01.contoso.local
deploy\install.cmd -DatabaseUrl postgresql://u:p@dbhost:5432/hclhub -SkipDbRestore
deploy\install.cmd -Dump D:\Backups\hcl-hub-latest.dump
deploy\install.cmd -UiPort 5173 -ApiPort 4000
```

What the Windows installer does:

| Step | What it does |
|---|---|
| 1 | Verifies Git, PowerShell and Node.js 20+ |
| 2 | Installs root and `server/` npm dependencies |
| 3 | Writes `server/.env`, `deploy/hub.env` and `.deploy-credentials` |
| 4 | Generates local development certificates |
| 5 | Generates Prisma client, applies migrations, optionally restores a dump, and seeds the local admin |

The Windows scripts expect PostgreSQL client tools to be installed locally if
you want backup or restore support. `deploy/runtime.ps1` automatically prefers
the highest PostgreSQL version found under `C:\Program Files\PostgreSQL\<version>\bin`.

The repository is **private**, so both the download and the clone need a
GitHub personal access token. A GitHub account password will not work —
password authentication for Git was removed, which is why `git clone` fails with
*"Invalid username or token"*. GitHub returns that same prompt for a repository
you cannot see **and** for one that does not exist, so double-check the
owner/name if a valid token still fails.

Create a fine-grained PAT with read-only **Contents** access to this repository,
then download the installer. Prompt for the token instead of typing it inline so
it never reaches your shell history:

```bash
sudo mkdir -p ~/software && sudo chown -R "$USER:$USER" ~/software
cd ~/software

read -rsp "GitHub token: " GH_TOKEN; echo
curl -H "Authorization: token $GH_TOKEN" -fsSL \
  https://raw.githubusercontent.com/raghavendra-bhaskar/Hcl-learning-hub/main/deploy/install.sh \
  -o install.sh
unset GH_TOKEN
```

`~/software` is created by root on a fresh VM, so the `chown` above is what lets
`hcluser` write into it. Skipping it makes curl fail with
`(23) Failure writing output to destination` — that error means the download
itself worked and only the local write was refused. If the repository is later
made public, the `-H "Authorization: token ..."` header can simply be dropped.

Verify the download before running it, since a truncated or error response would
otherwise be executed as a script:

```bash
head -3 install.sh    # must start with #!/bin/bash
```

### Running on a connected VM

`deploy/install.sh` is a self-contained bootstrap: download **only that file**,
run it, and it installs every prerequisite, clones the repo into
`hcl-learning-hub/`, restores the database and leaves the selected runtime
ready to start.

Run it as your normal user — **not** with `sudo`. It calls `sudo` itself for the
package steps; running the whole script as root leaves `node_modules` and the
clone owned by root.

```bash
cd ~/software
bash install.sh                      # prompts for containers or kubernetes
bash install.sh --mode kubernetes
bash install.sh --mode containers
```

The current connected-VM installer path does the following:

| Step | What it does |
|---|---|
| 1 | Installs `git`, `curl`, `openssl`, and a container build runtime |
| 2 | Installs or reuses the selected runtime target (`podman`/`docker` containers or `k3s`) |
| 3 | Clones `hcl-learning-hub/` (prompts for the token if private) |
| 4 | Builds the API and web images from the current repository state |
| 5 | Restores the **freshest install dump** it can find |
| 6 | Starts the selected runtime and opens the required ports |

Fresh install dump selection order is now:

1. `--dump <file>` if supplied
2. newest `scripts/hcl-hub-manual-admin-v*.dump`
3. `backups/latest.dump`
4. legacy `scripts/backup.dump`

Useful options:

```bash
bash install.sh --host blmycldtl596461.nonprod.hclpnp.com   # explicit FQDN
bash install.sh --mode kubernetes                           # skip the interactive prompt
bash install.sh --dump /tmp/current.dump                    # restore a specific dump
bash install.sh --skip-db-restore                           # empty database
bash install.sh --branch develop
bash install.sh --repo https://github.com/example/private-repo.git
bash install.sh --token <github-pat>
```

#### If PostgreSQL cannot be installed

On RHEL with an **expired subscription**, `dnf install postgresql-server` fails
with `No match for argument: postgresql-server` because the AppStream repository
is no longer reachable. The installer detects this and automatically falls back
to the PostgreSQL community (PGDG) repository, which needs no Red Hat
subscription. PGDG installs to `/usr/pgsql-<n>/` and the service is named
`postgresql-<n>`; the scripts record both in `deploy/hub.env`, so
`start.sh` and `sync.sh` keep working without further changes.

Two PGDG quirks the installer handles for you:

- PGDG publishes per **major** release (`rhel-9`), but RHEL expands
  `$releasever` to the **minor** version (`9.0`), so the stock repo file 404s on
  `repomd.xml`. The installer rewrites the URLs to the major version and keeps a
  `.hcl-hub.bak` copy.
- The repo RPM enables every `pgdg<N>` repo. An unreachable one (for example
  `pgdg18`) aborts the whole transaction, so only the major being installed is
  enabled.

If PGDG is also blocked, point the Hub at a database you already have:

```bash
bash install.sh --database-url postgresql://user:pass@dbhost:5432/hclhub
```

That skips the local server entirely. You still need the `psql` and `pg_restore`
client tools on the VM for the dump restore to run. To keep it all on one host,
run PostgreSQL as a container and point at that:

```bash
podman run -d --name hcl-postgres -p 5432:5432 \
  -e POSTGRES_USER=hcluser -e POSTGRES_PASSWORD='<pick-one>' -e POSTGRES_DB=hclhub \
  -v hcl-pgdata:/var/lib/postgresql/data --restart unless-stopped \
  docker.io/postgres:16-alpine

bash install.sh --database-url postgresql://hcluser:'<pick-one>'@127.0.0.1:5432/hclhub
```

### Start, stop and sync

All three take care of everything — you never run `npm run dev` in `AI-Quest`
and again in `server/`. The root dev script already starts the API and the UI
together, and `start.sh` wraps it as a background service with logs, a PID file
and health checks.

```bash
cd ~/software/hcl-learning-hub

bash deploy/start.sh        # PostgreSQL + API + UI, one command
bash deploy/stop.sh         # stops UI + API (data intact)
bash deploy/sync.sh         # backup DB -> git pull -> deps -> migrate -> restart
bash deploy/sync.sh --version 1.0.1   # same sync, but tag this rollout with a product version
bash deploy/sync.sh --code-only  # git pull -> deps -> Prisma client -> restart; no DB work
bash deploy/sync.sh --offline    # use files copied into the working tree; skip Git
bash deploy/rollback.sh     # roll back to the previous recorded version + backup
bash deploy/uninstall.sh    # stop and remove the source deployment from this VM
```

| Script | Options |
|---|---|
| `start.sh` | `--foreground` to run attached to the terminal |
| `stop.sh` | `--with-db` to stop PostgreSQL too |
| `sync.sh` | `--version <label>`, `--code-only`, `--offline`, `--restore <dump> --replace-database`, `--no-restart`, `--backup-only` |
| `rollback.sh` | `--to-version <label>`, `--restore <dump>`, `--no-restore`, `--no-restart`, `--yes` |
| `uninstall.sh` | `--no-backup`, `--purge-db`, `--purge-backups`, `--yes` |

`sync.sh` is what you run after any further development. It **always takes a
database backup first** into `backups/` (keeping the 10 most recent), then stops
the Hub, pulls the branch, reinstalls dependencies, regenerates the Prisma
client, applies new migrations and starts everything again. Local edits are
stashed automatically rather than blocking the pull.

Each sync can now be tagged with your own rollout number using
`--version <label>`. Release metadata is written into `releases/`:

- `releases/current-release.env`
- `releases/previous-release.env`
- `releases/release-<timestamp>-<commit>.env`

That metadata is what `deploy/rollback.sh` uses to jump back to the previous
source version.

For a **code-only rollout** on a VM where `pg_dump` is unavailable or the
database is managed separately, run `bash deploy/sync.sh --code-only`. It pulls
GitHub changes, refreshes dependencies, regenerates the Prisma client, and
restarts the application. It deliberately does not back up, migrate, or restore
the database. Full database replacement requires the explicit
`--restore <dump> --replace-database` options because it replaces users and all
learning activity along with course content.

To copy **course content only** from a development dump while keeping each
environment's accounts, settings, and learner activity, run the course importer
instead of a full database restore:

```bash
cd ~/software/hcl-learning-hub
npm --prefix server run restore:course -- --dump /path/to/course.dump --slug ai-quest --apply
```

The importer makes a safety backup and restores only the selected course and
its course-moderator setting. Use the course slug you intend to update.

For a **manual/offline rollout**, first copy the complete release files into the
existing install directory without replacing `.git`, credentials, runtime data,
or backups. Then run `bash deploy/sync.sh --offline` as the deployment user
(not with `sudo`). This skips Git fetch and auto-stash, but still takes the
normal database safety backup, builds and imports the images, applies startup
migrations, and restarts the workloads. It does not restore a dump unless
`--restore` is explicitly supplied together with `--replace-database`; this
full replacement discards the destination's users and learning activity.

Logs and state live in the install directory:

```bash
tail -f logs/hub.log        # combined API + UI output
cat .deploy-credentials     # admin password, DB password (mode 600)
ls backups/                 # pre-sync database dumps
ls releases/                # rollout version metadata used by rollback.sh
```

### Windows start, stop and sync

On Windows, run the matching `.cmd` wrappers from the repository root:

```powershell
deploy\start.cmd
deploy\stop.cmd
deploy\sync.cmd
deploy\sync.cmd -Version 1.0.1
deploy\sync.cmd -CodeOnly
deploy\sync.cmd -Restore latest
deploy\upgrade.cmd
```

| Script | Options |
|---|---|
| `install.cmd` | `-ServerHost <fqdn>`, `-DatabaseUrl <url>`, `-Dump <file>`, `-SkipDbRestore`, `-UiPort <port>`, `-ApiPort <port>` |
| `start.cmd` | `-Foreground` |
| `stop.cmd` | `-WithDb` prints a reminder; PostgreSQL service stop remains manual on Windows |
| `sync.cmd` | `-Version <label>`, `-CodeOnly`, `-Restore <dump|latest>`, `-NoRestart`, `-BackupOnly`, `-NoBackup` |
| `upgrade.cmd` | `-Version <label>`, `-Restore <dump|latest>`, `-CodeOnly`, `-NoRestart`, `-NoBackup` |

`sync.cmd` mirrors the Linux sync flow: it can create a fresh backup, stop the
running app, pull Git changes, refresh dependencies, regenerate Prisma, apply
migrations, optionally replace the database with `-Restore <dump>
-ReplaceDatabase`, and start the app again.

### Administration sidebar updates

- **Settings** is now the top-level admin sidebar group for course, deployment,
  learner tracker, and help-session administration.
- **Authentication** is a dedicated admin group for **Okta Users**,
  **Internal Security**, and **Authentication Realm**.
- **Integrations** is a dedicated admin group for **Ollama** and the **MCP**
  connection surface.
- The deployment rollback selector now uses explicit dark/light dropdown colors
  so the recorded-version list remains readable on the VM browser.
- `MCP_CONNECTION_GUIDE.md` documents how to start the local VS Code course MCP
  bridge and connect it to the VM API; a remote HTTP MCP endpoint is not implemented.

### VM sync and versioned rollout steps

For your VM `blmycldtl596461.nonprod.hclpnp.com`, the normal source upgrade flow is:

```bash
cd ~/software/hcl-learning-hub
git status
bash deploy/sync.sh --version 1.0.1
```

What happens during that sync:

1. A new database dump is created in `backups/`.
2. `backups/latest.dump` is refreshed to point to the newest dump copy.
3. The newest matching `scripts/hcl-hub-manual-admin-v*.dump` is preferred as the
   restore source for upgrade/preview work when one exists, so the VM can keep
   using the latest manually captured admin dump.
4. Existing file and directory modes are preserved across the upgrade, including
   after a failed sync, while group/world write and setuid/setgid permissions are
   removed. Shell scripts gain owner execute permission. Credentials, environment
   files, private `.key` files, and database `.dump` files are restricted to `600`.
   New application files keep Git/npm permissions and the deployment user's umask.
5. The current app is stopped.
6. The latest Git code is fetched and fast-forwarded. If GitHub cannot be reached
   or the branch cannot be fast-forwarded, the upgrade stops rather than building
   or restarting with stale code. Container and Kubernetes upgrade paths follow
   the same rule.
7. Dependencies and Prisma client are refreshed.
8. Migrations run.
9. The app restarts on the upgraded code.
10. Rollout metadata is written into `releases/`.

If a raw file copy resets the execute bit before you can start the sync, run the
first recovery invocation as:

```bash
bash deploy/upgrade.sh
```

This recovers script execution without applying recursive `777`, which would
make application files and database dumps writable by every system user.
Permissions already lost in an earlier copy cannot be recovered from a later
snapshot.

When an upgrade restores a database dump, the current `ai.provider` setting is
captured before the restore and reapplied afterward, preserving saved endpoints,
models, active integrations, and API keys. A failure to capture or reapply it
stops the upgrade and reports the error; recovery SQL is kept in a restricted
temporary file if reapplication fails. New Ollama integrations default to
`http://hclswl2learninghub:11434`. Save that hostname once under **Administration
→ AI Provider** if the existing configuration still uses localhost; upgrades
preserve saved custom endpoints rather than replacing them with defaults.

If you want a rollback later:

```bash
cd ~/software/hcl-learning-hub
bash deploy/rollback.sh                 # go to previous recorded release
bash deploy/rollback.sh --to-version 1.0.1
```

`rollback.sh` takes a fresh **safety backup first**, then checks out the earlier
commit and restores the matching pre-sync dump unless you pass `--no-restore`.

### Cross-platform sync workflows

Use the scripts according to the machine that is hosting the application:

| Host machine | Install | Start | Stop | Sync |
|---|---|---|---|---|
| Linux VM | `bash deploy/install.sh` | `bash deploy/start.sh` | `bash deploy/stop.sh` | `bash deploy/sync.sh` |
| Windows host | `deploy\install.cmd` | `deploy\start.cmd` | `deploy\stop.cmd` | `deploy\sync.cmd` |

Typical flows:

1. **Windows laptop backing up a Linux VM**
   - Run `deploy/Backup-Remote.ps1` on Windows.
   - It calls `deploy/sync.sh --backup-only` on the VM over SSH.
   - The newest dump is copied back to Windows for safekeeping.

2. **Linux VM restoring a dump created elsewhere**
   - Copy the `.dump` file into `backups/` or `scripts/` on the VM.
   - For a full replacement only, run `bash deploy/sync.sh --restore <file> --replace-database`.
   - To preserve this environment's users and activity, use the course-only importer above.

3. **Windows host restoring a dump from a Linux VM**
   - Copy the `.dump` file into `backups\`, `scripts\`, or another local path on Windows.
   - For a full replacement only, run `deploy\sync.cmd -Restore <file> -ReplaceDatabase`.
   - To preserve this environment's users and activity, use the course-only importer above.

4. **Code-only rollout when database movement is handled separately**
   - Linux: `bash deploy/sync.sh --code-only`
   - Windows: `deploy\sync.cmd -CodeOnly`

Do not copy `node_modules` or `server/node_modules` between Windows and Linux.
Only move source files and PostgreSQL dump files between operating systems.

Re-running an installer on an existing environment also skips a full database
restore by default. To intentionally replace that environment's data, use
`--replace-database` with the container installer, `--reset-data` with the
Kubernetes installer, or `-ReplaceDatabase` with the Windows installer. These
are destructive operations; use the course-only importer when you only need to
update course content.

### Database backup and restore

**Which user?** Everything uses the application role **`hcluser`** (the owner of
the `hclhub` database), not the `postgres` superuser. Its password is generated
at install time and stored in `.deploy-credentials`. Backup and restore use the
same role, so no superuser access is needed for day-to-day operation.

| Task | OS user | DB role | Why |
|---|---|---|---|
| `pg_dump` / `pg_restore` of `hclhub` | `hcluser` | `hcluser` | Owns every object in the database |
| Cluster-wide roles dump (`pg_dumpall --globals-only`) | `postgres` | `postgres` | Roles live outside any single database |

On the VM, the simplest backup is:

```bash
cd ~/software/hcl-learning-hub
bash deploy/sync.sh --backup-only      # -> backups/hcl-hub-<timestamp>.dump
```

`deploy/sync.sh` also refreshes `backups/latest.dump` every time it creates a
new backup, so the most recent dump is always easy to find.

That is safe while the Hub is running — `pg_dump` takes a consistent snapshot
and does not lock the application out.

The equivalent manual command, if you prefer to run it yourself:

```bash
cd ~/software/hcl-learning-hub
export PGPASSWORD="$(grep '^DB_PASSWORD=' .deploy-credentials | cut -d= -f2-)"
pg_dump -h 127.0.0.1 -p 5432 -U hcluser -d hclhub \
        --format=custom --no-owner --no-acl \
        -f backups/manual-$(date +%Y%m%d-%H%M%S).dump
unset PGPASSWORD
```

Restore a dump (this **overwrites** current data):

```bash
bash deploy/sync.sh --restore backups/hcl-hub-20260928-140000.dump --replace-database
bash deploy/sync.sh --restore latest --replace-database
```

`--no-owner --no-acl` on dump and `--clean --if-exists` on restore are what let a
dump taken on one VM load cleanly onto another where roles may differ.

The files in `scripts/` such as `scripts/backup.dump` and `scripts/backup1.dump`
are static dump files kept in the repository for install/restore scenarios. New
operational backups created on the VM are written under `backups/`, not back into
`scripts/`.

To refresh the install baseline from the current development database before a
new clean VM install, run this from the repository root on the development
machine:

```bash
npm run dump:refresh-install
```

That command creates a fresh custom-format PostgreSQL dump from the current dev
database, writes a new versioned `scripts/hcl-hub-manual-admin-v*.dump`, updates
`backups/latest.dump`, and refreshes `scripts/backup.dump` for older workflows.

### Rollback and uninstall

Rollback script:

```bash
cd ~/software/hcl-learning-hub
bash deploy/rollback.sh
bash deploy/rollback.sh --to-version 1.0.1
bash deploy/rollback.sh --to-version 1.0.1 --no-restore
```

Uninstall script:

```bash
cd ~/software/hcl-learning-hub
bash deploy/uninstall.sh
bash deploy/uninstall.sh --purge-db --purge-backups --yes
```

`uninstall.sh` stops the application first and, by default, takes one final
backup before removing the source deployment.

### Kubernetes or not?

Not every deployment of this project runs on Kubernetes.

- `deploy/install.sh --mode containers` = **VM container deployment**
- `deploy/install.sh --mode kubernetes` and `k8s/` = **k3s / Kubernetes deployment path**
- `packaging/` = offline container bundle path

If you are operating a k3s deployment, use the dedicated Kubernetes operations
guide in `k8s/README.md` for scaling, sync, uninstall, and restore workflows.

If you want to check whether a host is running the Kubernetes flavor:

```bash
k3s kubectl get ns hcl-learning-hub
k3s kubectl get deploy,sts,svc,pods -n hcl-learning-hub
k3s kubectl get pods -n hcl-learning-hub -o wide
```

Expected main workloads in k3s mode are:

- `deployment/web`
- `deployment/api`
- `statefulset/postgres`

Only `api` and `web` are horizontally scalable in the current manifests.
`postgres` remains a single-primary StatefulSet and must stay at `1` replica
unless the database layer is redesigned for HA replication/failover.

There is also a helper validator:

```bash
bash scripts/validate.sh
```

That script auto-detects whether the host is running `k3s`, `podman`, `docker`,
or no container runtime, and prints the current pod/container state.

### Automatic backups from a Windows laptop

[deploy/Backup-Remote.ps1](deploy/Backup-Remote.ps1) triggers the dump on the VM,
copies it to your laptop, verifies it and prunes old copies. Database credentials
stay on the VM — the script never sees them.

```powershell
# One-off
.\deploy\Backup-Remote.ps1 -VmHost blmycldtl596461.nonprod.hclpnp.com

# Daily at 02:00, unattended
.\deploy\Backup-Remote.ps1 -VmHost blmycldtl596461.nonprod.hclpnp.com `
                           -Destination D:\HclHubBackups -InstallTask
```

**Key-based SSH is required** for the scheduled task — a background task cannot
answer a password prompt, so the script runs SSH in `BatchMode` and fails fast
with instructions rather than hanging. Set the key up once:

```powershell
ssh-keygen -t ed25519 -C "hcl-hub-backup"
type $env:USERPROFILE\.ssh\id_ed25519.pub | ssh hcluser@<vm> `
  "mkdir -p ~/.ssh && chmod 700 ~/.ssh && cat >> ~/.ssh/authorized_keys && chmod 600 ~/.ssh/authorized_keys"
ssh hcluser@<vm> "echo ok"     # must NOT prompt for a password
```

| Parameter | Default | Purpose |
|---|---|---|
| `-VmUser` | `hcluser` | SSH user |
| `-InstallDir` | `/home/<user>/software/hcl-learning-hub` | Hub location on the VM |
| `-Destination` | `%USERPROFILE%\HclHubBackups` | Local folder |
| `-KeepDays` | `30` | Prune local dumps older than this (`0` disables) |
| `-IdentityFile` | — | Explicit private key |
| `-TaskTime` | `02:00` | Schedule time with `-InstallTask` |

The script checks the downloaded file starts with the `PGDMP` magic bytes, so a
truncated transfer is reported instead of sitting unnoticed until you need it.

### Logging in locally

The **Local account** form on the login page authenticates against the `User`
table — it is not a static env-var check. A sign-in works only if a row exists
with that email, `isLocalUser = true` and a bcrypt `passwordHash`.

Setting `LOCAL_ADMIN_PASSWORD` alone does **not** create that row; it is only the
password that `server/scripts/seed-admin.mjs` hashes. Initial setup creates the
account if it does not already exist. Startup and repeated seeder runs leave an
existing account—including its password, role, and profile—unchanged:

| Field | Value |
|---|---|
| Email | `admin@local` |
| Password | `ADMIN_PASSWORD` from `.deploy-credentials` |
| Role | `ADMIN` |

If you intentionally need to reset the password, use the dedicated
`server/scripts/reset-admin-password.mjs` command; do not rerun the bootstrap
seeder for password changes.

If you see **Invalid credentials** right after an install, check whether the
restore actually loaded any users:

```bash
PGPASSWORD="$(grep '^DB_PASSWORD=' .deploy-credentials | cut -d= -f2-)" \
  psql -h 127.0.0.1 -U "$(grep '^DB_USER=' .deploy-credentials | cut -d= -f2-)" \
       -d "$(grep '^DB_NAME=' .deploy-credentials | cut -d= -f2-)" \
       -tAc 'SELECT count(*) FROM "User";'
```

`0` or `1` means the dump's users were not restored — see the version note below.

### pg_restore version compatibility

A custom-format dump records an archive version that `pg_restore` refuses to
read if it is **newer than the tool**. This is the most common cause of a
restore that exits non-zero and leaves an empty database:

| Archive version | Written by | Minimum `pg_restore` |
|---|---|---|
| `1.14` | PostgreSQL ≤ 15 | 12 |
| `1.15` | PostgreSQL 16 | 16 |
| `1.16` | PostgreSQL 17 | 17 |

Check what you have:

```bash
od -An -tu1 -j5 -N2 scripts/backup.dump   # prints e.g. "1 16"  -> archive 1.16
pg_restore --version                      # the client that must be >= the table above
```

RHEL 9 ships `pg_restore` 14, so a 1.16 dump fails with
`unsupported version (1.16) in file header`. The installer now detects this and
tells you before attempting the restore.

The simplest fix is to run a container whose PostgreSQL major is at least as new
as the dump, and restore using **that container's** `pg_restore`:

```bash
podman rm -f hcl-postgres
podman run -d --name hcl-postgres -p 5432:5432 \
  -e POSTGRES_USER=hcl_hub -e POSTGRES_PASSWORD=hcl_hub_dev \
  -e POSTGRES_DB=hcl_learning_hub \
  -v hcl-pgdata:/var/lib/postgresql/data --restart unless-stopped \
  docker.io/postgres:17-alpine

cd ~/software/hcl-learning-hub
podman cp scripts/backup.dump hcl-postgres:/tmp/backup.dump
podman exec -e PGPASSWORD=hcl_hub_dev hcl-postgres \
  pg_restore -U hcl_hub -d hcl_learning_hub \
             --clean --if-exists --no-owner --no-acl /tmp/backup.dump
```

Then restart the Hub so Prisma reconnects:

```bash
bash deploy/stop.sh && bash deploy/start.sh
```

### Hostname access and the TLS certificate

The installer detects the machine FQDN and generates a self-signed certificate
whose SAN covers the FQDN, the short hostname and the IP, so
`https://blmycldtl596461.nonprod.hclpnp.com:5173` works without a name mismatch.
It also sets `FRONTEND_ORIGIN` in `server/.env` to that same URL.

If the hostname changes, regenerate the certificate and update the origin:

```bash
rm -rf certs
CERT_CN=blmycldtl596461 \
CERT_FQDN=blmycldtl596461.nonprod.hclpnp.com \
  node scripts/generate-certs.js
# then edit FRONTEND_ORIGIN in server/.env and run: bash deploy/stop.sh && bash deploy/start.sh
```

The certificate is self-signed, so the browser warns once. Click
**Advanced → Proceed** for both the UI and `https://<fqdn>:4000/health`.

> **Never copy `node_modules` from Windows to Linux.** npm installs
> platform-specific native binaries and Prisma generates a platform-specific
> query engine. Copying them produces
> `Cannot find module @rollup/rollup-linux-x64-gnu`,
> `You installed esbuild for another platform`, and
> `Prisma Client could not locate the Query Engine for runtime "rhel-openssl-3.0.x"`.
> `install.sh` deletes both `node_modules` trees before installing for this reason.

Do not run `npm install -g npm@latest`. npm 12 requires Node 22+ and fails with
`EBADENGINE` on Node 20; the npm bundled with Node 20 is correct for this project.

## Offline / air-gap installation

Air-gapped hosts cannot build from source — the `Dockerfile`s start from
`node:20-alpine`, so `podman build` fails with
`pinging container registry registry-1.docker.io`. Use the pre-built bundles
instead: images are built once on a connected machine and shipped as tar
archives, together with the installer, start/stop scripts and the database dump.

### Build the bundle (on a connected machine)

```bash
bash packaging/build-bundle.sh                 # -> dist-bundle/hcl-learning-hub-1.0.0-linux.tar.gz
bash packaging/build-bundle.sh --with-docker   # also embeds the Docker Engine
```

```powershell
powershell -ExecutionPolicy Bypass -File packaging\build-bundle.ps1 -WithExe
# -> dist-bundle\hcl-learning-hub-1.0.0-windows.zip  (contains hcl-learning-hub-setup.exe)
```

### Install on the air-gapped host

```bash
# Linux
tar -xzf hcl-learning-hub-1.0.0-linux.tar.gz
cd hcl-learning-hub-1.0.0-linux
sudo bash install.sh
```

```text
# Windows
Extract the .zip, then right-click hcl-learning-hub-setup.exe -> Run as administrator
(or install.cmd if your bundle was built without the EXE)
```

The installer runs all pre-flight checks, loads the container images offline,
generates secrets, starts PostgreSQL, **restores `db/backup.dump` automatically**,
then starts the API and web tiers and registers auto-start (`systemd` on Linux,
a scheduled task on Windows).

### Start, stop and restore

| Action | Linux | Windows |
|---|---|---|
| Start | `sudo bash start.sh` | `start.cmd` |
| Stop | `sudo bash stop.sh` | `stop.cmd` |
| Restore a dump | `sudo bash restore-db.sh --dump <file>` | `.\Restore-Db.ps1 -DumpFile <file>` |

Full operator documentation: [packaging/README.md](packaging/README.md) and
[packaging/bundle/BUNDLE-README.md](packaging/bundle/BUNDLE-README.md).

## Recent changes

- AI Quest and DevOps Loop landing pages were simplified to match shared course pages.
- Hero XP/level panels were removed from course landing pages so the landing view stays focused on overview content.
- AI Quest header navigation now keeps only `Course Hub` and `Quests`, removing the separate `Leaderboard` and `Avatar` entries.
- Avatar Editor light-mode styling was refreshed for cards, inputs, buttons, and preview panels.
- Course levels now support course-specific titles and icons instead of relying on one global level title set.
- AI Quest, DevOps Loop, and DB-backed courses now resolve level titles through shared course-level helper logic.
- Opening hero text on course pages was reduced for better fit and consistency.
- Shared course learning pages now use an AI Quest-style layout with left-side navigation and a right-side detail/video frame.
- Module learning videos now play inside the right-side frame for shared course learn pages.
- Video embed handling was centralized so shared and legacy flows resolve playable YouTube, playlist, Google Drive, and direct video URLs consistently.
- DevOps legacy solution-center videos now use runtime fallback mapping for older placeholder links.
- Course editor validation now blocks non-playable video resources such as YouTube search-result URLs.

## Local development

### Local Ollama AI Tutor

1. Start Ollama on the machine reachable by the Hub API (run `ollama serve` only if Ollama is not already running). Install an HCL-approved local chat model if needed; the Hub does not download models automatically.
2. Sign in as an administrator and open **Administration > Integrations > AI Provider**.
3. Enter `http://localhost:11434` when the API and Ollama run on the same laptop. Models are discovered automatically from `/api/tags`; models currently loaded in memory are marked **running** using `/api/ps`. Installed models need not already be loaded to select them.
4. Select a chat-capable model, enable AI, and save. `/api/show` checks its capabilities before activation and inference. Cloud models, direct Ollama cloud endpoints, and embedding-only models are rejected. Other provider profiles can be stored, but only local/self-hosted Ollama inference is supported. Use **Test Saved Provider** to compare answers after saving.
5. Learners can open **AI Tutor** in course quests/assessments and **AI Help** in Help Session. **Answer depth** offers step-by-step, balanced, and advanced explanations. Recent conversation provides session-level adaptation; conversations are not persisted and clear when leaving the page or changing the course/help scope.
6. Help Session follows the current course, or provides General Platform Support outside courses. On a course editor page, administrators can use **AI Course Topic Builder** to generate a reviewable outline from a short description, then add the approved weeks, modules, and topics.

Endpoint connectivity is from the **backend**, not the browser. With Docker Desktop, use `http://host.docker.internal:11434`; for a remote API, use a private address reachable from that server, not its `localhost`. Ollama may need a listening address that accepts that connection. Restrict firewall access to the backend; do not expose an unauthenticated Ollama server to the public internet. Browser CORS changes are not needed because the API proxies requests.

**Model settings and limits:** The default context window is 8,192 tokens and the default output budget is 2,048 tokens. Replies use the configured output budget rather than a short, question-length-based ceiling; output is bounded to half the effective context window to reserve input space. Context is capped at the model's reported native limit. The question, relevant excerpts, and newest whole chat messages are packed into an approximate byte-based budget with a safety reserve, not an exact tokenizer count. Up to 12 recent messages are accepted. Reasoning controls are sent only when the model explicitly supports them; selecting High cannot add reasoning capability to a model that lacks it. Unsupported controls and reduced limits produce visible warnings, and answers stopped by the output limit are marked incomplete.

Larger, more capable models can improve explanations but need more RAM/VRAM and may be much slower when weights spill onto the CPU. Context size also increases memory use. Compare representative Hub questions, technical examples, follow-ups, and unknown-policy questions before changing the active model; neither parameter count nor a larger token budget guarantees accuracy. Prompt and retrieval improvements do not give a small local model frontier-model capability.

Retrieval-augmented generation (RAG) uses MiniSearch full-text retrieval over course descriptions, module topics, assessment scenarios, learning topics, and explanations in PostgreSQL. Course chat retrieves only the selected course and its help details. AI Help searches Hub courses, platform help, and only the signed-in user's global/team-visible process-document text that is not restricted, archived, or tagged `Needs Review`. Team filters are applied to database retrieval before excerpts enter the AI corpus. The catalog distinguishes coming-soon previews from live courses. Long documents are split into overlapping excerpts, and follow-up retrieval uses recent user questions, not assistant claims. Content edits are available on the next question without an indexing job. Linked videos, PDFs, and external websites are **not** downloaded or indexed by tutor chat; add their instructional text as course topics or reviewed process knowledge to make it retrievable.

Hub-specific policies, response times, people, course structure, and product procedures must be supported by supplied excerpts. Missing facts should be referred to the moderator rather than guessed. When no relevant excerpt exists, the model may still explain related general technical concepts, labelled **General technical guidance (not verified against Hub material)**. Tutor/help chat does not browse the web or call cloud inference. This restriction does not change the separate course builder's external-resource discovery.

Only references cited in the answer are displayed. Invalid citation numbers fail explicitly, private thinking fields are not returned, and uncited answers display a warning not to treat them as verified Hub policy. Citation checks validate reference numbers, **not whether the cited text supports every claim**. Models can hallucinate, omit labels, or ignore scope instructions; verify important procedures and commands against authoritative documentation. The tutor is a study aid, not an assessment-integrity boundary, and its corpus includes explanations.

Questions, recent chat, and retrieved Hub text are sent to the administrator-configured Ollama endpoint, including moderator contact details present in retrieved help content. Student profile, credential, and progress records are not added as context. AI is disabled by default; existing configurations receive default context settings without a schema migration or embedding model. Application checks are not a network-isolation guarantee: use an HCL-controlled server and enforce network egress restrictions where local-only operation is required.

Tutor inference has a five-minute timeout, bounded input/output, one active request per user, and four concurrent requests per API process. Nginx allows 330 seconds for the upstream response so the API can return its timeout error. Align any additional reverse proxies with that limit. For a multi-replica deployment, use a shared limiter before increasing usage. Endpoint configuration is trusted-admin functionality.

Verify the AI integration with `npm run test:ai --prefix server`, `npm run build --prefix server`, and `npm run build`.

### Run in development mode

```bash
npm run dev
```

This starts:

- UI: Vite dev server
- API: `server/src/index.ts` in watch mode

If `PORT 4000 already in use` appears, another API process is already running. Stop that old backend process first, then run `npm run dev` again.

### Build for production check

```bash
npm run build
```

This does **not** start the app. It only creates the production frontend bundle and is used to verify that the UI compiles successfully.

### Preview production build locally

```bash
npm run preview
```

## Which command should I use?

- Use `npm run dev` while developing, testing UI changes, or checking live behavior.
- Use `npm run build` before pushing or publishing to confirm the frontend compiles cleanly.
- Use both during normal work: `dev` while editing, `build` before finalizing changes.

## Which port should I use?

- Primary frontend port is `5173`.
- If `5173` is already occupied, Vite may move to `5174` automatically.
- Use whichever port Vite shows in the terminal for the **current** running UI session.
- The backend API remains on `4000`.

In normal cases, use:

- Frontend: `https://localhost:5173`
- API proxy target: `http://localhost:4000`

If Vite switches ports, then use `https://localhost:5174` for that run.

## GitHub update workflow for each change

After finishing a logical change:

1. Review changed files.
2. Run `npm run build`.
3. Stage files.
4. Commit with a clear message.
5. Push to GitHub.

Typical commands:

```bash
git status
git add .
git commit -m "Update course learn-page video playback and landing-page UI"
git push
```

Recommended habit:

- Commit per small feature or bug fix.
- Do **not** wait too long before committing.
- Use clear commit messages describing the actual change.

Example commit messages:

- `fix: remove AI Quest and DevOps hero stats panels`
- `fix: unify course video embed playback`
- `feat: align shared course learn window with AI Quest layout`
