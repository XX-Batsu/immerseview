# Troubleshooting

## `input/output error` during `electron-builder` on WSL2

### Symptom

```
unlinkat /workspaces/immerseview/dist-electron/win-unpacked/d3dcompiler_47.dll: input/output error
```

This happens when `electron-builder` tries to clean its previous output
directory (`dist-electron/win-unpacked/`) and WSL2 cannot delete a file
that Windows has an outstanding handle on — typically `d3dcompiler_47.dll`
or other DLLs that Windows Defender or an antivirus has briefly opened.

### Fixes, in order of preference

1. **Manually delete `dist-electron/` from Windows Explorer.**
   Navigate to `\\wsl$\<your distro>\workspaces\immerseview\dist-electron`,
   delete the whole folder, then re-run the build from WSL2.

2. **Use the bundled clean script.**
   ```bash
   npm run clean:dist && npm run package:win
   # or
   npm run package:win:clean
   ```
   This runs `rm -rf dist-electron` and falls back to a warning message if
   Linux cannot remove the files.

3. **Change the output directory.** Edit `package.json` →
   `build.directories.output` to a fresh path such as `dist-electron-new/`.
   The old directory can be deleted later, out-of-band.

4. **Build directly on Windows.** Run `npm install` and
   `npm run package:win:portable` from a Windows shell (PowerShell or
   cmd). The I/O race only occurs on WSL2 because the NTFS driver and
   Windows share the same filesystem.

### Preventive measures

- Close any process (File Explorer preview pane, antivirus real-time scan,
  previously launched portable `.exe`) that might be holding a file handle
  into `dist-electron/` before re-running the build.
- If the CI/CD pipeline runs on WSL2, consider adding a brief sleep between
  `rm -rf` and the builder invocation, or retrying once on EIO.
