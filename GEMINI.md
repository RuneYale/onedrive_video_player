# OneDrive Video Player (NSH 0.12.0 · Windows)

Build & test: `$env:CARGO_TARGET_DIR = "D:\.nsh\target"; nsh check; nsh test`

## Coding Rules

See [docs/NSH_CODING_GUIDE.md](docs/NSH_CODING_GUIDE.md) for the full NSH 0.12.0 rule set. Hard constraints:

- Theme colors come from `theme.json` via `token()` / `uiColors()` / Tailwind token classes; no hardcoded hex/rgba in new UI code (data colors like `src/models/subtitle.ts` excepted).
- Unbounded lists (directories, playlists) must use virtualized `<List>` with domain `keyExtractor` and `estimatedItemSize`; `<Each>` keys must be domain `id`, never index.
- Keep `signal` private inside `src/stores/`; derive with `computed` / `linkedSignal`, avoid `effect` + microtask `.set()`, use `untracked()` (no `.peek()` in NSH 0.12.0), always release timers/listeners in `cleanup`.
- Keep `nsh.json` `capabilities.network.hosts` accurate (object format in NSH 0.12.0).
- Route all storage writes through `src/services/storageAdapter.ts`, keep `restoreBounds={false}`, forbid `backdropFilter` over video surfaces, and keep files ≤800 lines.
- Verify exact API signatures in `.nsh/types/` before coding (`reduceMotion()` is not yet exported in NSH 0.12.0).