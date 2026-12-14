# Open in VS Code (Orca plugin)

Opens the focused Orca workspace in VS Code with `Cmd+Shift+O`.
Workspaces on a Remote Orca Server are opened over Remote-SSH (`ssh-remote+lab`); local workspaces open directly.

## Install

Orca → Settings → Plugins → Development folders… → add this directory.

`Cmd+Shift+O` is also Orca's default for "Open markdown tab"; unbind it in Settings → Shortcuts if the plugin shortcut does not fire.

Change `REMOTE_SSH_HOST` in `src/worker.ts` to the `~/.ssh/config` host of your server.
