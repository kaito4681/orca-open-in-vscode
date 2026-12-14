# Open in VS Code

An [Orca](https://github.com/stablyai/orca) plugin that opens the focused workspace in VS Code with `Cmd+Shift+O`.

Built for macOS. On Linux it uses `code` from `PATH` and the shortcut is `Ctrl+Shift+O`; Windows is not supported.

- Local workspaces open directly.
- Workspaces on a Remote Orca Server open over [Remote-SSH](https://marketplace.visualstudio.com/items?itemName=ms-vscode-remote.remote-ssh), using the SSH host you set.
- SSH workspaces are not handled; use the workspace's built-in **Open in** menu for them.

## Requirements

- Orca 1.4.248 or later
- VS Code with the `code` CLI (found on `PATH`, in `/opt/homebrew/bin` or `/usr/local/bin`, or inside `Visual Studio Code.app`)
- For Remote Orca Servers: the Remote-SSH extension and a host in `~/.ssh/config` that reaches the server

## Install

In Orca, open **Settings → Plugins → Add plugin → From a Git URL…**, enter this as the **Repository URL**, and approve the access it asks for:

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

`Cmd+Shift+O` is also Orca's default for **Open markdown tab**. While the plugin is enabled, its shortcut replaces that one (Orca lists this when you approve the plugin). To keep opening markdown tabs from the keyboard, give **Open markdown tab** another shortcut in **Settings → Shortcuts**.

## License

MIT
