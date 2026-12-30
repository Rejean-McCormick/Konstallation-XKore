# XKore root launcher — Windows

Double-click **Konstallation-XKore.cmd** in the application root, or run it from Command Prompt:

```cmd
Konstallation-XKore.cmd
Konstallation-XKore.cmd --locale en
Konstallation-XKore.cmd --no-open
```

The new root entry point runs Node.js directly. It does not call PowerShell, change execution-policy settings, unblock downloads, or disable code-signing checks.

The local private-reader prerequisites remain: Node.js >= 24.15.0 on PATH, compatible project dependencies, a built `dist/index.html` (run `npm run build` after restoring compatible dependencies), the existing Python launcher and a verified, selected private Kristal Manager generation. No demo fallback is selected implicitly.

The launcher keeps the existing manifest/audit hash verification, read-only Manager recheck, fixed loopback address/port 4331 and six-language routing checks, including the XKore projection and evidence smoke test in the chosen language. It refuses invalid or occupied configurations. It does not change registry pins, data, authorization or publication state. The inherited PowerShell launcher remains available for historical workflows and is not called by this root launcher.

Keep the console open while using XKore; stop the service you own with Ctrl+C. If the launcher fails, review its diagnostic. Do not broaden an administrator-managed execution policy, bypass the Manager recheck or regenerate a private corpus to force startup.

This hotfix has been developed against source and synthetic tests; the actual Windows/Manager environment still needs testing on the owner's workstation.
