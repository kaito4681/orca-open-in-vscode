# Open in VS Code

An [Orca](https://github.com/stablyai/orca) plugin that opens the focused workspace in VS Code with `Cmd+Shift+O`.

macOS only. It is not tested on Linux or Windows.

- Local workspaces open directly.
- Workspaces on an SSH target open over [Remote-SSH](https://marketplace.visualstudio.com/items?itemName=ms-vscode-remote.remote-ssh), using the target's name as the SSH host. Targets Orca imported from `~/.ssh/config` are named after their host; give a target you added by hand the name of a `~/.ssh/config` host.
- Workspaces on a Remote Orca Server open over Remote-SSH. The SSH host is the one you set, or else the address Orca connects to the server at.

## Requirements

- Orca 1.4.248 or later
- VS Code with the `code` CLI (found on `PATH`, in `/opt/homebrew/bin` or `/usr/local/bin`, or inside `Visual Studio Code.app`)
- For SSH targets and Remote Orca Servers: the Remote-SSH extension and a host in `~/.ssh/config` that reaches the machine
- For SSH targets and Remote Orca Servers: Orca's `orca` CLI (on `PATH`, in `/usr/local/bin` or `~/.local/bin`, or inside `Orca.app`), which the plugin asks for the target's name or the server's address

## Install

In Orca, open **Settings → Plugins → Add plugin → From a Git URL…**, enter this as the **Repository URL**, and approve the access it asks for:

```text
https://github.com/kaito4681/orca-open-in-vscode
```

Or from the Orca CLI (it prints the `--approve` fingerprint to rerun with):

```sh
orca plugin install kaito4681/orca-open-in-vscode
```

Orca installs the newest version tag.

For Remote Orca Servers, the plugin uses the address Orca connects to the server at (for example `100.109.145.96`) as the SSH host. Your `~/.ssh/config` must let `ssh <that address>` log in. To use another host, set **SSH host for Remote Orca Servers** in the plugin's settings to a `~/.ssh/config` host of the server.

## Update

Orca updates the plugin to the newest version tag. Any of these works:

- **Settings → Plugins**: press the update button on the plugin's row, or use **Updates** / **Update all…** at the top of the list.
- **Automatically**: turn on **Update plugins automatically** in the settings menu of **Settings → Plugins**.
- **CLI**:

  ```sh
  orca plugin update kaito4681.open-in-vscode
  ```

An update that asks for more access than the installed version stops at **Update needs review** until you approve it. From the CLI, rerun the command it prints with `--approve <fingerprint>`.

## Shortcut conflict

`Cmd+Shift+O` is also Orca's default for **Open markdown tab**. While the plugin is enabled, its shortcut replaces that one (Orca lists this when you approve the plugin). To keep opening markdown tabs from the keyboard, give **Open markdown tab** another shortcut in **Settings → Shortcuts**.

## License

MIT
