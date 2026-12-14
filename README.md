# Open in VS Code

An [Orca](https://github.com/stablyai/orca) plugin that opens the focused workspace in VS Code with `Cmd+Shift+O` (`Ctrl+Shift+O` on Linux and Windows).

- Local workspaces open directly.
- Workspaces on a Remote Orca Server open over [Remote-SSH](https://marketplace.visualstudio.com/items?itemName=ms-vscode-remote.remote-ssh), using the SSH host you set.
- SSH workspaces are not handled; use Orca's built-in **Open in** for them.

## Requirements

- Orca 1.4.248 or later
- VS Code with the `code` CLI (found on `PATH`, in `/opt/homebrew/bin` or `/usr/local/bin`, or inside `Visual Studio Code.app`)
- For Remote Orca Servers: the Remote-SSH extension and a host in `~/.ssh/config` that reaches the server

## Install

In Orca, open **Settings → Plugins**, install from the repository URL, and approve the access it asks for:

```text
https://github.com/kaito4681/orca-open-in-vscode
```

Or from the Orca CLI (it prints the `--approve` fingerprint to rerun with):

```sh
orca plugin install kaito4681/orca-open-in-vscode
```

Orca installs the newest version tag. Update later with `orca plugin update kaito4681.open-in-vscode`.

For Remote Orca Servers, set **SSH host for Remote Orca Servers** in the plugin's settings to the `~/.ssh/config` host of the server.

## Shortcut conflict

`Cmd+Shift+O` is also Orca's default for **Open markdown tab**. If the shortcut opens a markdown tab instead, unbind or rebind that command in **Settings → Shortcuts**.

## License

MIT
