# Installing the workflow guest launcher

Each live step starts a new Linux process. The scheduler keeps its database connections and authorizes the single completed outcome. The guest receives the executable, event and replay prefix only after its entry guard reports an empty environment, zero extra descriptors and a separate guest uid.

## Install the runtime

Use Ubuntu 24.04 or a compatible Linux host with Python 3.12, glibc, libkeyutils1, sudo, mount, network, PID and IPC namespaces, and the repository's pinned Node version and dependencies. Stage from a trusted release as a build user. Install the staged tree and launcher as root. The example assumes a fresh installation.

```sh
node scripts/workflow-isolate/stage.mjs /var/tmp/northstar-workflow-release
sudo install -d -o root -g root -m 0755 /opt/northstar/workflow-guest /usr/local/libexec
sudo cp -r /var/tmp/northstar-workflow-release/. /opt/northstar/workflow-guest/
sudo chown -R root:root /opt/northstar/workflow-guest
sudo chmod -R go-w /opt/northstar/workflow-guest
sudo install -o root -g root -m 0755 scripts/workflow-isolate/launcher.py /usr/local/libexec/northstar-workflow-launcher
```

The launcher checks that every ancestor and every entry in the tree is root-owned with group and other write bits clear. The staged tree must contain only regular files and directories. It contains Node, its shared libraries, the entry guard, the step evaluator and QuickJS 0.32.0. Keep application sources, keys, configuration files and writable host mounts outside it. Stage replacements in a fresh directory and swap them while the scheduler is stopped.

Run the scheduler as an ordinary account with empty effective, permitted, inheritable and ambient capability sets. Give that account this single command permission in a root-owned mode 0440 sudoers file, checked with `visudo -cf`. The command-specific defaults preserve fd 3 and keep the lifetime pipe intact.

```sudoers
Defaults!/usr/local/libexec/northstar-workflow-launcher closefrom=4,!use_pty
northstar-runner ALL=(root) NOPASSWD:NOSETENV: /usr/local/libexec/northstar-workflow-launcher ""
```

The empty argument string restricts the rule to a launcher with zero arguments. The launcher reads a canonical tenant UUID from stdin. It chooses the account, executable, filesystem and arguments itself. The run payload travels on the separate fd 3 socket. Do not grant this service general sudo access, setuid binaries of its own or file capabilities.

## Provision a tenant

Reserve local numeric uid/gid pairs 60000 through 64999 exclusively for workflow guests. Assign a free pair to each tenant. The login is `nswf-` followed by lowercase, unpadded base32 of all 16 UUID bytes. Keep these accounts local, locked, without a home or supplementary groups. Preserve assignments across node replacements.

```sh
tenant_id=00000000-0000-0000-0000-000000000001
guest_id=60141
guest_name=$(python3 -c 'import base64,sys,uuid; print("nswf-"+base64.b32encode(uuid.UUID(sys.argv[1]).bytes).decode().lower().rstrip("="))' "$tenant_id")
sudo groupadd -g "$guest_id" "$guest_name"
sudo useradd -M -N -u "$guest_id" -g "$guest_id" -s /usr/sbin/nologin "$guest_name"
```

The launcher joins a fresh anonymous session keyring, clears supplementary groups, drops real, effective and saved ids, sets no-new-privileges and execs with an empty environment. Its private mount tree contains a fresh `/proc` with `hidepid=2`. Each step has its own PID and IPC namespaces and a disconnected network namespace. The ELF entry guard sets and verifies `PR_SET_DUMPABLE=0` **after exec** and counts inherited descriptors before Node opens its event-loop descriptors. Stdio points to `/dev/null`. Closing the supervisor's lifetime pipe makes the launcher kill and reap namespace init, including its descendants.

The pilot entry in S5 must await `selfTestWorkflowIsolate(tenantId)` from the workflow-worker package entry under the actual service account. It runs a real QuickJS step and requires a successful process exit. A missing account, uid alias, launcher or runtime installation refuses the step. Only an explicit local-demo selection can use the thread. It checks the installed store mode and both live database connections.

Before the first real tenant activates a workflow, the owner must name the engine owner and deputy in [the engine patch policy](engine-patch-policy.md).
