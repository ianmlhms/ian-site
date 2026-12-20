"""Refresh only Lux Roam's SW manifest, with the site's own renderer."""
import sys
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import gamedata_manifest as game

if __name__ == '__main__':
    files = game.compute_hashes('lux-roam')
    sizes = {name: (Path('pb/lux-roam/data')/name).stat().st_size for name in files}
    print(len(files), 'files,', sum(sizes.values()), 'bytes, largest', max(sizes.values()))
    assert max(sizes.values()) <= 1_500_000
    Path(game.manifest_path('lux-roam')).write_text(game.render(files))
