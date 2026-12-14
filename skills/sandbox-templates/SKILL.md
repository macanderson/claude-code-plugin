---
name: sandbox-templates
description: "Build, test and fix the template of an Oxagen cloud environment (a sandbox runtime), the image every agent sandbox on Oxagen cloud starts from. Use when the person wants agents to run their repository in cloud sandboxes, when a template build or template test fails, or when a sandbox run is refused with template_not_ready or template_lacks_harness."
---

# Sandbox templates

A **cloud environment** runs each agent run in its own sandbox on Oxagen cloud. The API calls it a **sandbox runtime** (`rtm_…`). It holds:

- **A template.** It is one of three things: a registry image (`registry`, such as `ubuntu:24.04`), an image pinned by its hash (`image`, `registry/name@sha256:…`), or a Dockerfile in a connected repository (`dockerfile`, `owner/repo:path@ref`). It can also list **services**, such as `postgres`, that start before the harness, and a **setup command** that the build runs once as root.
- **Harnesses:** any of `claude-code`, `codex` and `stella`.
- **A size:** `small` (2 vCPU, 4 GiB), `medium` (4 vCPU, 8 GiB) or `large` (8 vCPU, 16 GiB). Each has a 20 GiB disk that grows to 100 GiB. `xlarge` (16 vCPU, 64 GiB) has a 100 GiB disk.
- **Egress:** `default` (the repository's platform and the public package registries), `allowlist` (only the hosts given, where `*.example.com` covers every subdomain) or `all`.
- **An environment** (`env_…`): the workspace environment whose variables and secrets enter each sandbox. Without one, the sandbox gets the workspace's default environment.

Oxagen builds the template before any run can start. Sandboxes bill the organization's credit wallet by the minute at their size.

## Let Oxagen write the template

`generate_sandbox_template` reads each linked repository's root and writes a Dockerfile, a start script per service, and a README under `sandbox/` in the steering repo. It reads these files:

- Node: `.node-version`, `.nvmrc`, `package.json` and its lockfile
- Python: `.python-version`, `pyproject.toml`, `uv.lock`, `requirements.txt`
- Rust: `rust-toolchain(.toml)`, `Cargo.toml`, `Cargo.lock`
- Go: `go.mod`
- Services: compose files

It has recipes for these services: `postgres`, `mysql`, `mongodb`, `redis`, `clickhouse` and `neo4j`. Anything it cannot do comes back as a **gap**:

| Gap | Meaning | Fill it by |
|---|---|---|
| `no-recipe` | A compose service with no recipe | A setup command that installs it, or your own Dockerfile |
| `private-image` | A compose image from a registry other than Docker Hub | Your own Dockerfile, plus the registry's host in the egress allowlist |
| `version-conflict` | Repositories ask for different versions of one toolchain or service | Pick one version with the person, then write your own Dockerfile or align the repositories |
| `unparseable` | A file that does not parse | Fix the file, or ignore the gap if the file does not matter |
| `unsupported` | A setting the generator does not carry over | Read the message, and add it with a setup command |

Always call `preview: true` first. It writes nothing. Show the person the files and the gaps before you write anything with `preview: false`, which opens a steering PR. The template exists once that PR merges.

## Read the local repository too

Detection reads only each repository's root on its default branch. Before you trust a preview, look at the local checkout for what it misses:

- Toolchain files in subfolders of a monorepo, such as `apps/*/package.json`, or a `.tool-versions` file.
- System packages the build or the tests need. Look in CI workflows (`apt-get install`, `brew install`), `Dockerfile`s and `devcontainer.json`.
- Environment variables the tests read. Look in `.env.example`, CI `env:` blocks and test setup files. These go in a workspace environment, not in the template. Never copy a secret's value into a template or a chat.
- Hosts the build fetches from outside the public registries, such as a private npm registry or a model API. These go in the egress allowlist.

When the gaps are many or the repository already has a working `Dockerfile` or devcontainer, a `dockerfile` template that points at it is often the better choice.

## Test it

After the build is ready:

1. `check_sandbox_template` starts a sandbox with no agent for at most 10 minutes. It checks that each service starts and which toolchains are on the `PATH`.
2. Read the result with `get_sandbox_template_test`. While it runs, call again about every 15 seconds. It ends passed, failed or expired.
3. On a failed build, read `get_sandbox_template_build_log` with the template ID (`rtp_…`) that `list_sandbox_runtimes` shows.

## Refusals

| Code | Fix |
|---|---|
| `template_not_ready` | The build is still running or failed. Read `list_sandbox_runtimes` and the build log |
| `template_lacks_harness` | The template was built on an older base layer. Rebuild it with `oxagen sandbox template rebuild <runtime>` |
| `environment_choice_required` | More than one cloud environment runs the harness. Ask the person which one |
| `oxagen_cloud_runtime_outdated` | The runtime was set up for an older kind of host. Create a new cloud environment and move its agents |

Only an organization Owner or a workspace Admin can create, change or test a cloud environment.

Docs: https://docs.oxagen.sh/docs/agent/sandboxes
