# yuvii.dev — project notes

Static one-page portfolio. No build step: GitHub Pages serves the repo root directly.

## Deploy

- Repo: `yuviii27/yuvii.dev`, branch `main`, Pages source = root.
- Live: https://yuvii.dev (apex). `www` 301s to apex. HTTPS enforced, Let's Encrypt cert.
- DNS at Namecheap: 4x A records on `@` (185.199.108-111.153), `www` CNAME -> `yuviii27.github.io`.

Push with a token that has **Contents: write** + **Pages: write**. The fine-grained
token must include Contents write or `git push` returns
`403 Resource not accessible by personal access token`.

## Gotchas hit before

- **Never write these files with PowerShell `Set-Content -Encoding utf8`** — it emits a
  UTF-8 BOM. A BOM in `CNAME` makes Pages silently ignore the custom domain. Use
  `[IO.File]::WriteAllText($path, $text, (New-Object System.Text.UTF8Encoding($false)))`.
- **Cache busting is manual and spans two files.** Bump `?v=N` in `index.html`
  (styles.css, main.js) *and* in `assets/js/main.js` (the dynamic `import("./scene.js?v=N")`).
  Miss the third one and returning visitors keep the stale `scene.js`.
- **Cert provisioning can stall.** If the Pages API reports `https_certificate: None`
  (not `pending`) after DNS is live, cycle the custom domain to force a new ACME
  challenge: `PUT /repos/{r}/pages` with `{"cname": null}`, wait ~20s, then
  `PUT` again with the real domain. Cert approves within a minute.
- Local Windows DNS cache can stay stale for a long time even when public resolvers
  agree. Verify live content with
  `curl --resolve "yuvii.dev:443:185.199.108.153" https://yuvii.dev/...` instead of
  trusting a bare `curl`.

## Scene tuning (`assets/js/scene.js`)

- Trees are `InstancedMesh` + `MeshBasicMaterial`, tinted per instance via `setColorAt`.
  They are the **only** thing using `scene.fog`; ridges have their own `uFog` uniform.
- Fog is `FogExp2`, so density is quadratic in distance. At `0.0045` the far treeline
  (z=-200, ~216 units out) was 61% blended into warm tan `#cbb092`, which turned the
  pines muddy olive. `0.0018` puts it at 14% and the green survives.
- Verify tree colour numerically rather than by eye: sample a horizontal row of the
  render and check `G-R`. Healthy dark green is `+10..+13`; olive is `+1..+5`.
- Sunset mode is intended to cast violet on the trees (G-R near 0 / negative). Don't
  "fix" that — it's the palette.
